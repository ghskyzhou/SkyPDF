import {RenderingStates} from 'pdfjs-dist/legacy/web/pdf_viewer.mjs'

// Keep decoded canvases for immediate reuse and compressed copies for longer
// jumps. Neither cache retains PDF pages or the original document.
function byteCache(limit, cost) {
  const entries=new Map()
  let bytes=0
  function drop(n) {
    bytes-=cost(entries.get(n))
    entries.delete(n)
  }
  return {
    has:n=>entries.has(n),
    get(n) {
      const value=entries.get(n)
      if(value) {
        entries.delete(n)
        entries.set(n,value)
      }
      return value
    },
    put(n,value) {
      if(entries.has(n)) drop(n)
      entries.set(n,value)
      bytes+=cost(value)
      while(bytes>limit) drop(entries.keys().next().value)
    },
    clear() { entries.clear(); bytes=0 }
  }
}

const MiB=1024*1024
const pixels=canvas=>canvas.width*canvas.height*4
const encode=canvas=>new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.9))

// WebKit may not expose idle callbacks. Schedule and cancel with the same API.
const hasIdle=typeof window.requestIdleCallback==='function' && typeof window.cancelIdleCallback==='function'
function deferPreview(callback,timeout) {
  return hasIdle ? window.requestIdleCallback(callback,{timeout}) : setTimeout(callback,Math.min(timeout,32))
}
function cancelPreview(id) {
  if(!id) return
  if(hasIdle) window.cancelIdleCallback(id)
  else clearTimeout(id)
}

export function createThumbnails(viewer,onFeature) {
  // Budget for the target, five neighbors and five reading pages at 800×1200.
  const frames=byteCache(44*MiB,pixels)
  const compressed=byteCache(72*MiB,blob=>blob.size)
  const tiles=byteCache(8*MiB,pixels)
  const visible=new Map(), features=new Map(), pending=new Map(), failed=new Set()
  let doc, current=1, target, callback, width, neighbors=[], chapters=[], cursor=1
  let frame, timer, idle, foreground, background, lastScroll=0
  const sample=document.createElement('canvas')
  sample.width=12
  sample.height=16
  const ctx=sample.getContext('2d',{willReadFrequently:true})
  function describe(n,canvas) {
    if(features.has(n)) return
    ctx.drawImage(canvas,0,0,12,16)
    const pixels=ctx.getImageData(0,0,12,16).data
    let ink=0, color=0
    for(let i=0;i<pixels.length;i+=4) {
      const r=pixels[i],g=pixels[i+1],b=pixels[i+2]
      ink+=255-(r+g+b)/3
      if(Math.max(r,g,b)-Math.min(r,g,b)>24) color++
    }
    features.set(n,{ink:Math.min(1,ink/8000),color:color>5})
    onFeature()
  }

  // Small overview tiles are outputs only. Never enlarge them for the rail.
  function mount(n,source) {
    const tile=visible.get(n)
    if(!tile || tile.firstChild) return
    let canvas=tiles.get(n)
    if(!canvas && source) {
      canvas=document.createElement('canvas')
      const scale=Math.min(168/source.width,220/source.height)
      canvas.width=Math.ceil(source.width*scale)
      canvas.height=Math.ceil(source.height*scale)
      canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height)
      tiles.put(n,canvas)
    }
    if(canvas) tile.replaceChildren(canvas)
  }
  function publish(n,canvas) {
    if(n===target || neighbors.includes(n) || Math.abs(n-current)<=2) frames.put(n,canvas)
    if(n===target) callback(canvas)
    mount(n,canvas)
  }

  function cancel(job) {
    if(!job || job.done || job.cancelled) return
    job.cancelled=true
    job.task?.cancel()
  }
  async function run(job) {
    const {book,n}=job
    pending.set(n,job)
    const valid=()=>book===doc && !job.cancelled && pending.get(n)===job
    let page
    try {
      const canvas=document.createElement('canvas')
      const blob=compressed.get(n)
      if(blob) {
        const bitmap=await createImageBitmap(blob)
        if(!valid()) {bitmap.close();return}
        canvas.width=bitmap.width
        canvas.height=bitmap.height
        const renderer=canvas.getContext('bitmaprenderer')
        if(renderer) renderer.transferFromImageBitmap(bitmap)
        else {
          canvas.getContext('2d').drawImage(bitmap,0,0)
          bitmap.close()
        }
        publish(n,canvas)
        return
      }

      page=await book.getPage(n)
      if(!valid()) return
      const size=page.getViewport({scale:1})
      const viewport=page.getViewport({scale:Math.min(width/size.width,1200/size.height)})
      canvas.width=Math.max(1,Math.round(viewport.width))
      canvas.height=Math.max(1,Math.round(viewport.height))
      const view=viewer.getPageView(n-1)
      if(view?.renderingState===RenderingStates.FINISHED &&
         view.canvas?.width>=canvas.width && view.canvas.height>=canvas.height) {
        canvas.getContext('2d').drawImage(view.canvas,0,0,canvas.width,canvas.height)
      } else {
        job.task=page.render({canvas,viewport})
        job.task.onContinue=resume=>{
          if(n===target || visible.has(n) || neighbors.includes(n)) resume()
          else deferPreview(()=>{if(valid()) resume()},90)
        }
        await job.task.promise
      }
      if(!valid()) return
      job.done=true
      publish(n,canvas)
      describe(n,canvas)
      const packed=await encode(canvas)
      if(packed && valid()) compressed.put(n,packed)
    } catch(error) {
      if(valid() && error.name!=='RenderingCancelledException') {
        failed.add(n)
        console.warn('Preview unavailable',n,error)
      }
    } finally {
      if(pending.get(n)===job) pending.delete(n)
      if(job===foreground) foreground=null
      if(job===background) background=null
      if(book===doc) {
        if(page && !viewer.getCachedPageViews().has(viewer.getPageView(n-1))) page.cleanup()
        if(target && !frames.has(target)) queueTarget()
        schedule()
      }
    }
  }

  // Decode cached pages immediately. Coalesce expensive PDF misses to one
  // target per animation frame, with only one foreground task in flight.
  function startTarget() {
    frame=0
    if(!doc || !target || foreground || !available(target) || frames.has(target)) return
    foreground={book:doc,n:target}
    run(foreground)
  }
  function queueTarget() {
    if(!doc || !target || foreground || !available(target)) return
    if(compressed.has(target)) {
      cancelAnimationFrame(frame)
      startTarget()
    } else if(!frame) frame=requestAnimationFrame(startTarget)
  }
  function seek(n,direction=1,show) {
    target=n
    callback=show
    neighbors=n?[1,-1,2,3,-2].map(k=>n+direction*k):[]
    if(foreground && foreground.n!==n) cancel(foreground)
    const hit=n && frames.get(n)
    if(hit) show(hit)
    else queueTarget()
    schedule()
    return !!hit
  }

  function available(n) {
    return n>0 && n<=doc.numPages && !pending.has(n) && !failed.has(n)
  }
  function nextPage() {
    for(const [n,tile] of visible) {
      if(!tile.firstChild && available(n)) return n
    }
    const near=neighbors.find(n=>available(n) && !frames.has(n))
    if(near) return near
    for(const step of [0,1,-1,2,-2]) {
      const n=current+step
      if(available(n) && !frames.has(n)) return n
    }
    // Visit each remaining page just once, even if a very large book evicts
    // earlier entries before the sweep finishes.
    while(chapters.length) {
      const n=chapters.pop()
      if(available(n) && !features.has(n)) return n
    }
    while(cursor<=doc.numPages) {
      if(pending.has(cursor) && !features.has(cursor)) return
      const n=cursor++
      if(available(n) && !features.has(n)) return n
    }
  }
  function pump() {
    idle=0
    if(!doc || background || document.hidden) return
    if(!visible.size && !target && performance.now()-lastScroll<150) return schedule(160)
    if(target && !frames.has(target) && !failed.has(target)) return
    const n=nextPage()
    if(!n) return
    const hit=frames.get(n)
    if(hit) { mount(n,hit);schedule();return }
    background={book:doc,n}
    run(background)
  }
  function schedule(delay=visible.size?0:12) {
    if(!doc || background || timer || idle || document.hidden) return
    timer=setTimeout(()=>{
      timer=0
      idle=deferPreview(pump,visible.size?30:220)
    },delay)
  }
  viewer.container.addEventListener('scroll',()=>{lastScroll=performance.now()},{passive:true})
  document.addEventListener('visibilitychange',()=>schedule())
  return {
    features,seek,
    follow(n) { current=n; schedule() },
    index(rows) {
      chapters=[...rows].sort((a,b)=>b[1].depth-a[1].depth || b[0]-a[0]).map(([n])=>n)
      schedule()
    },
    reset(source) {
      clearTimeout(timer)
      cancelPreview(idle)
      cancelAnimationFrame(frame)
      timer=idle=frame=0
      for(const job of pending.values()) cancel(job)
      for(const store of [frames,compressed,tiles,features,pending,visible,failed]) store.clear()
      doc=source
      current=cursor=1
      chapters=[]
      neighbors=[]
      foreground=background=target=callback=null
      // A single resolution for the lifetime of this document, including zoom.
      width=Math.round(Math.min(800,Math.max(640,innerHeight*.56*.71*Math.max(1.6,devicePixelRatio))))
      schedule(100)
    },
    clearTiles() {visible.clear();schedule()},
    watch(n,tile) {
      if(!tile) visible.delete(n)
      else {
        visible.set(n,tile)
        mount(n,frames.get(n))
      }
      schedule(0)
    }
  }
}
