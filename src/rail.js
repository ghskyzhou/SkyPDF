import {createSpine} from './spine.js'


export function createRail(root, viewer, jump, thumbs) {
  const spine=createSpine(root,show,hide,n=>{
    cancel()
    jump(n)
    viewer.container.focus({preventScroll:true})
  })
  const ticks = root.querySelector('canvas')
  const ctx = ticks.getContext('2d')
  const peek = root.querySelector('.bookPeek')
  const image = peek.querySelector('div')
  const label = peek.querySelector('output')
  const title = peek.querySelector('strong')
  const hits=document.createElement('div')
  hits.className='findHits'
  root.append(hits)
  const results=new Map()
  let chooseResult,selectedHit
  let sections=[], headings = new Map(), fineY
  const levels = [
    {length:22, weight:2, radius:10, color:'#ddd'},
    {length:17, weight:1, radius:6, color:'#aaa'},
    {length:13, weight:0, radius:3.5, color:'#929292'},
    {length:10, weight:0, radius:2, color:'#777'}
  ]
  const level = row => levels[Math.min(row.depth,levels.length-1)]
  let doc, current, hovered, nearby, wheel = 0
  let direction = 1, drag, cancelled=false, marks=[]
  const targetLabel=document.createElement('small')
  targetLabel.hidden=true
  root.append(targetLabel)
  let pitch = 0
  const clamp = (n,min,max) => Math.max(min,Math.min(n,max))

  // Keep hit testing independent of animation and draw at device resolution.
  function layout() {
    if(!doc || !root.clientHeight) return
    const ratio = window.devicePixelRatio
    ticks.width = Math.round(root.clientWidth*ratio)
    ticks.height = Math.round(root.clientHeight*ratio)
    pitch = ticks.height/doc.numPages
    spine.layout()
    draw()
  }
  function draw() {
    if(!doc || !pitch) return
    const unit = ticks.width/32
    const thickness = clamp(Math.floor(pitch*.38),1,Math.round(3*unit))
    function line(n,length,color,h=thickness) {
      ctx.fillStyle = color
      const y = clamp(Math.round((n-.5)*pitch-h/2),0,ticks.height-h)
      ctx.fillRect(Math.round((23-length)*unit),y,Math.round(length*unit),h)
    }
    ctx.clearRect(0,0,ticks.width,ticks.height)
    const detailed=root.classList.contains('near')
    const dense = pitch<3*unit
    for(let n=1;n<=doc.numPages;n++) {
      // Vary the length at five- and ten-page intervals on dense displays.
      const major = !headings.size && dense && n%10===0
      const length = headings.size ? (dense?5:7) : dense ? (major?12:n%5===0?9:6) : 10
      const feature=thumbs.features.get(n)
      const detail=feature && detailed
      const shade=detail?Math.round(64+feature.ink*76):0
      line(n,length,detail?(feature.color?'#81aabb':'rgb('+shade+','+shade+','+shade+')'):major?'#828282':dense?'#454545':'#565656')
    }
    function marker(n,color) {
      const row=headings.get(n)
      const style=row && level(row)
      const width=style?.length ?? (headings.size?8:13)
      const height=thickness+Math.round((style?.weight || 0)*unit)
      line(n,width,color || style.color,color?Math.max(height,Math.round(3*unit)):height)
    }
    for(const n of headings.keys()) marker(n)
    if(detailed && spine.currentChapter) marker(spine.currentChapter,'#f0a264')
    for(const n of marks) line(n,13,'#c6a4ed',Math.max(thickness,2*unit))
    marker(current,'#f0a264')
    if(hovered && hovered!==current) marker(hovered,'#eee')
  }

  function caption(n) {
    label.textContent=n+' / '+doc.numPages
    const section=sections.findLast(k=>k<=n)
    const count=results.get(n)?.dataset.count
    title.textContent=[count?count+' 处匹配':'',marks.includes(n)?'书签':'',spine.annotated.has(n)?'笔记与高亮':'',headings.get(section)?.title].filter(Boolean).join(' · ')
  }
  function request(n) {
    const hit=thumbs.seek(n,direction,canvas=>{
      if(n!==hovered || !doc) return
      if(!image.style.getPropertyValue('--ratio')) {
        const size=viewer.getPageView(0)?.viewport || canvas
        image.style.setProperty('--ratio',clamp(size.width/size.height,.55,1.8))
      }
      targetLabel.hidden=true
      image.replaceChildren(canvas)
      caption(n)
      peek.hidden=false
    })
    if(!hit && hovered===n) clearImage()
  }
  function clearImage() {
    peek.hidden=true
    label.textContent=''
    image.replaceChildren()
  }
  function show(n) {
    if(hovered===n) return
    if(hovered) direction=Math.sign(n-hovered)
    hovered=n
    spine.point(n)
    targetLabel.textContent=n
    targetLabel.style.top=clamp((n-.5)*root.clientHeight/doc.numPages,0,root.clientHeight)+'px'
    targetLabel.hidden=false
    request(n)
    draw()
  }
  function hide() {
    hovered=nearby=null
    spine.point(null)
    thumbs.seek(null)
    fineY=null
    wheel=0
    targetLabel.hidden=true
    clearImage()
    draw()
  }
  function pageAt(e) {
    const mark=spine.markerAt(e)
    if(mark && !drag?.moved) return mark
    const rect=root.getBoundingClientRect()
    const step=rect.height/doc.numPages
    const y=e.clientY-rect.top
    const raw=clamp(1+Math.floor(y/step),1,doc.numPages)
    if(results.size && e.clientX>=rect.right-hits.offsetWidth && !drag?.moved && !e.altKey) {
      let nearest, distance=5
      for(let n=Math.max(1,raw-Math.ceil(5/step));n<=Math.min(doc.numPages,raw+Math.ceil(5/step));n++) {
        const d=Math.abs(y-(n-.5)*step)
        if(results.has(n) && (n===raw || d<distance)) { nearest=n;distance=d }
      }
      if(nearest) return nearest
    }
    if(!headings.size || drag?.moved || e.altKey || e.clientX>rect.right-6 || headings.has(raw)) return raw
    // Score by distance in CSS pixels so major chapters attract from farther away.
    let best=raw, score=1
    const reach=Math.ceil(levels[0].radius/step)+1
    for(let n=Math.max(1,raw-reach);n<=Math.min(doc.numPages,raw+reach);n++) {
      const row=headings.get(n)
      if(!row) continue
      const distance=Math.abs(y-(n-.5)*step)
      const ratio=distance/(step/2+level(row).radius)
      if(ratio<score) { best=n; score=ratio }
    }
    return best
  }
  root.parentElement.addEventListener('pointermove',e=>{
    if(!doc || !root.clientHeight || viewer.container.classList.contains('movingTag')) return
    const r=root.getBoundingClientRect()
    const inPanel=spine.panel.contains(e.target)
    const near=inPanel || drag!=null || (e.clientX<=r.right && e.clientX>r.left-80 && e.clientY>=r.top-24 && e.clientY<=r.bottom+24)
    spine.expand(near && !cancelled)
    if(inPanel) return
    if(root.classList.contains('near')!==near) {
      root.classList.toggle('near',near)
      draw()
    }
    if(hovered || cancelled) return
    const target=near ? pageAt(e) : null
    if(target===nearby) return
    nearby=target
    if(nearby) request(nearby)
    else thumbs.seek(null)
  })
  root.onpointermove=e=>{
    if(cancelled) return
    if(drag && Math.abs(e.clientY-drag.y)>2) drag.moved=true
    if(fineY!=null && Math.abs(e.clientY-fineY)<2 && !e.altKey) return
    fineY=null
    show(pageAt(e))
  }
  root.onpointerleave=()=>{ if(!drag) { cancelled=false; hide() } }
  function cancel() {
    if(drag) cancelled=true
    spine.expand(false)
    root.classList.remove('near')
    drag=null
    hide()
  }
  root.onpointercancel=cancel
  root.onpointerdown=e=>{
    if(e.button!==0) return
    cancelled=false
    spine.expand(true)
    if(!hovered || e.altKey) show(pageAt(e))
    drag={y:e.clientY,moved:false}
    root.setPointerCapture(e.pointerId)
  }
  root.onpointerup=e=>{
    if(!drag || cancelled || e.button!==0) return
    const n=drag.moved ? pageAt(e) : hovered
    drag=null
    hide()
    spine.expand(false)
    root.classList.remove('near')
    const rect=root.getBoundingClientRect()
    if(results.has(n) && e.clientX>=rect.right-hits.offsetWidth && !e.altKey) return chooseResult(n)
    if(n && e.clientX>=rect.left-90) jump(n)
    viewer.container.focus({preventScroll:true})
  }
  // Fine-tune a target even when several pages share one screen pixel.
  root.addEventListener('wheel',e=>{
    if(e.ctrlKey || e.metaKey) return
    e.preventDefault()
    wheel+=(e.deltaY || e.deltaX)*(e.deltaMode===0?1:32)
    if(Math.abs(wheel)<35) return
    fineY=e.clientY
    const stride=e.shiftKey?10:clamp(Math.round(Math.abs(wheel)/110),1,12)
    show(clamp((hovered || pageAt(e))+Math.sign(wheel)*stride,1,doc.numPages))
    wheel=0
  },{passive:false})
  root.onkeydown=e=>{
    const n=hovered || current
    const target={ArrowUp:n-1,ArrowDown:n+1,ArrowLeft:n-1,ArrowRight:n+1,Home:1,End:doc.numPages}[e.key]
    if(!target && target!==0) return
    e.preventDefault()
    e.stopPropagation()
    hide()
    jump(clamp(target,1,doc.numPages))
  }
  window.addEventListener('blur',cancel)
  new ResizeObserver(layout).observe(root)
  return {
    clearResults() {
      results.clear()
      hits.replaceChildren()
      selectedHit=null
      if(hovered && !peek.hidden) caption(hovered)
    },
    markResult(n,count,choose) {
      if(!doc || results.has(n)) return
      chooseResult=choose
      const tick=document.createElement('i')
      tick.dataset.page=n
      tick.dataset.count=count
      tick.style.top=(n-.5)*100/doc.numPages+'%'
      results.set(n,tick)
      hits.append(tick)
      if(n===hovered && !peek.hidden) caption(n)
    },
    selectResult(n) {
      selectedHit?.classList.remove('current')
      selectedHit=results.get(n)
      selectedHit?.classList.add('current')
    },
    draw,
    cancel,
    preview(n) { spine.expand(true);show(n) },
    tags:spine.tags,
    clearPreview:hide,
    get exploring() { return !!(hovered || drag || root.parentElement.classList.contains('unfold')) },
    get headings() { return headings },
    annotate(bookmarks) {
      marks=bookmarks
      draw()
    },
    setHeadings(rows) {
      headings=rows
      spine.index(rows)
      sections=[...rows.keys()].sort((a,b)=>a-b)
      thumbs.index(rows)
      if(hovered && !peek.hidden) caption(hovered)
      draw()
    },
    reset(source) {
      sections=[]
      headings=new Map()
      marks=[]
      drag=null
      cancelled=false
      image.style.removeProperty('--ratio')
      doc=source
      spine.reset(source)
      current=1
      pitch=0
      hide()
      root.hidden=!doc
      root.classList.remove('near')
      if(!doc) return
      root.style.height=doc.numPages*16+'px'
      root.setAttribute('aria-valuemax',doc.numPages)
      root.setAttribute('aria-valuenow',1)
      layout()
    },
    follow(n) {
      if(!doc || current===n) return
      current=n
      thumbs.follow(n)
      spine.update(n)
      root.setAttribute('aria-valuenow',n)
      draw()
    }
  }
}
