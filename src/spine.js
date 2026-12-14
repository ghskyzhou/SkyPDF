import {AnnotationType} from 'pdfjs-dist/legacy/build/pdf.mjs'
import './spine.css'

const noteTypes=new Set([AnnotationType.TEXT,AnnotationType.FREETEXT,AnnotationType.HIGHLIGHT,
  AnnotationType.UNDERLINE,AnnotationType.SQUIGGLY,AnnotationType.STRIKEOUT,AnnotationType.INK])

export function createSpine(root,preview,leave,choose) {
  const workspace=root.parentElement
  const panel=document.createElement('div')
  panel.id='spine'
  panel.className='bookSpine'
  panel.setAttribute('aria-label','章节导航')
  const names=document.createElement('div')
  names.className='chapters'
  const line=document.createElement('div')
  line.className='locator'
  const notes=document.createElement('div')
  notes.className='notes'
  const section=document.createElement('div')
  section.className='sectionHint'
  section.hidden=true
  const caption=document.createElement('span')
  section.append(caption)
  const subheads=new Map()
  const tagNames=document.createElement('div')
  tagNames.className='tagNames'
  panel.append(names,tagNames,section)
  root.before(panel)
  root.append(notes,line)
  let doc,rows=[],current=1,active,hover,scanTimer,groups=[]
  const annotated=new Set()
  const y=n=>(n-.5)*root.clientHeight/doc.numPages
  const percent=n=>(n-.5)*100/doc.numPages+'%'
  function indexed() {
    workspace.classList.toggle('indexed',rows.length>0 || groups.length>0)
  }
  function positionTags() {
    if(!groups.length) return
    const height=root.clientHeight
    const extra=Math.max(0,(workspace.clientHeight-height)/2-12)
    const occupied=[y(current)]
    for(const button of names.children) {
      occupied.push(parseFloat(button.style.top)+parseFloat(button.style.getPropertyValue('--shift')))
    }
    for(const group of groups) {
      const at=group.top
      let crowded=false
      for(const button of group.captions) {
        let center
        for(let offset=0;offset<=96 && center===undefined;offset+=2) {
          for(const candidate of [at+offset,at-offset]) {
            if(candidate<11-extra || candidate>height+extra-11) continue
            if(occupied.every(pos=>Math.abs(pos-candidate)>=22)) {
              center=candidate
              break
            }
          }
        }
        button.hidden=center===undefined
        if(button.hidden) {crowded=true;continue}
        occupied.push(center)
        button.style.top=center+'px'
        button.style.setProperty('--delta',(at-center)+'px')
      }
      group.element.classList.toggle('crowded',crowded)
    }
  }

  function chapters() {
    if(!doc || !root.clientHeight) return
    const height=root.clientHeight
    const taken=new Set()
    const fragment=document.createDocumentFragment()
    const activePage=rows.findLast(r=>r.n<=current)?.n
    const order=rows.slice().sort((a,b)=>Number(b.n===activePage)-Number(a.n===activePage)||a.n-b.n)
    // Leave the page mapping fixed. Suppress crowded captions, never shift their ticks.
    for(const row of order) {
      const point=y(row.n)
      const center=Math.max(9,Math.min(height-9,point))
      const slot=Math.round(center)
      if(taken.has(slot)) continue
      for(let i=slot-23;i<=slot+23;i++) taken.add(i)
      const button=document.createElement('button')
      button.style.top=center+'px'
      button.style.setProperty('--dy',(point-center)+'px')
      button.dataset.page=row.n
      const caption=document.createElement('span')
      caption.textContent=row.title
      button.append(caption)
      button.title=row.title+' · 第 '+row.n+' 页'
      if(row.n===activePage) button.setAttribute('aria-current','location')
      if(row.n===hover) button.classList.add('previewed')
      button.onpointermove=e=>{if(e.movementX || e.movementY) preview(row.n)}
      button.onfocus=()=>preview(row.n)
      button.onclick=()=>choose(row.n)
      fragment.append(button)
    }
    active=activePage
    names.replaceChildren(fragment)
  }
  function showSection() {
    const title=subheads.get(hover)
    section.hidden=!title
    if(!title) return
    caption.textContent=title
    const point=y(hover)
    section.style.top=point+'px'
    // Keep the tick at its real page position and move only the caption.
    const half=caption.offsetHeight/2
    const limit=root.clientHeight-half
    const obstacles=[{at:y(current),radius:4}]
    for(const button of names.children) {
      obstacles.push({at:parseFloat(button.style.top)+parseFloat(button.style.getPropertyValue('--shift')),radius:13})
    }
    for(const button of tagNames.children) {
      if(!button.hidden) obstacles.push({at:parseFloat(button.style.top),radius:11})
    }
    const candidates=[point,half,limit]
    for(const {at,radius} of obstacles) candidates.push(at-radius-half,at+radius+half)
    const center=candidates.sort((a,b)=>Math.abs(a-point)-Math.abs(b-point))
      .find(c=>Math.abs(c-point)<=42 && c>=half && c<=limit && obstacles.every(o=>Math.abs(c-o.at)>=half+o.radius-.01))
    const shift=(center??Math.max(half,Math.min(limit,point)))-point
    section.style.setProperty('--offset',shift+'px')
  }
  function locate() {
    if(!doc) return
    line.style.top=percent(current)
    line.dataset.page=current
    const top=y(current)
    for(const button of names.children) {
      const distance=top-parseFloat(button.style.top)
      const adjust=Math.abs(distance)<11 ? (distance<0 || top<21?12+distance:distance-12) : 0
      button.style.setProperty('--shift',adjust+'px')
    }
    positionTags()
    showSection()
  }
  function layout() {
    if(!doc) return
    panel.style.height=root.clientHeight+'px'
    chapters()
    locate()
  }
  function expand(open) {
    if(!doc) open=false
    if(open===workspace.classList.contains('unfold')) return
    panel.inert=!open
    workspace.classList.toggle('unfold',open)
    if(open) locate()
  }
  panel.onpointerleave=e=>{
    if(e.relatedTarget instanceof Node && root.contains(e.relatedTarget)) return
    expand(false)
    leave()
  }
  panel.onpointermove=e=>{
    if((e.target===panel || e.target===names) && hover) leave()
  }
  workspace.onpointerleave=()=>expand(false)

  // Read embedded markup in small batches without decoding the page images.
  async function scan(source,start=1) {
    if(doc!==source) return
    const end=Math.min(start+8,source.numPages+1)
    const batch=Array.from({length:end-start},(_,i)=>start+i)
    await Promise.allSettled(batch.map(async n=>{
      const page=await source.getPage(n)
      if(source!==doc) return
      const annotations=await page.getAnnotations()
      if(source!==doc || !annotations.some(a=>noteTypes.has(a.annotationType))) return
      annotated.add(n)
      const bar=document.createElement('i')
      bar.dataset.page=n
      bar.style.top=percent(n)
      notes.append(bar)
    }))
    if(doc===source && end<=source.numPages) scanTimer=setTimeout(()=>scan(source,end),35)
  }

  return {
    panel,expand,layout,annotated,
    get currentChapter() { return active },
    reset(source) {
      clearTimeout(scanTimer)
      doc=source
      rows=[]
      subheads.clear()
      section.hidden=true
      current=1
      active=hover=null
      annotated.clear()
      notes.replaceChildren()
      names.replaceChildren()
      tagNames.replaceChildren()
      groups=[]
      workspace.classList.remove('indexed')
      panel.inert=true
      expand(false)
      if(source) scanTimer=setTimeout(()=>scan(source),300)
    },
    index(headings) {
      // Some PDF outlines start with a non-clickable container above the chapters.
      let chapterDepth=Infinity
      for(const row of headings.values()) chapterDepth=Math.min(chapterDepth,row.depth)
      rows=[]
      subheads.clear()
      for(const [n,row] of headings) {
        if(row.depth===chapterDepth) rows.push({n,title:row.title})
        else subheads.set(n,row.title)
      }
      rows.sort((a,b)=>a.n-b.n)
      indexed()
      layout()
    },
    tags(next,go) {
      groups=next
      tagNames.replaceChildren()
      for(const group of groups) {
        group.captions=group.tags.map(tag=>{
          const button=document.createElement('button')
          button.dataset.page=tag.n
          button.style.setProperty('--tag',tag.color)
          button.title=tag.text
          const text=document.createElement('span')
          text.textContent=tag.text
          button.append(text)
          button.onpointermove=e=>{if(e.movementX || e.movementY) preview(tag.n)}
          button.onfocus=()=>preview(tag.n)
          button.onclick=()=>go(tag)
          tagNames.append(button)
          return button
        })
      }
      indexed()
      if(doc) positionTags()
    },
    update(n) {
      current=n
      if(rows.findLast(r=>r.n<=current)?.n!==active) chapters()
      locate()
    },
    point(n) {
      if(n===hover) return
      names.querySelector('.previewed')?.classList.remove('previewed')
      hover=n
      showSection()
      if(n) names.querySelector('[data-page="'+n+'"]')?.classList.add('previewed')
    },
    markerAt(e) {
      if(e.target?.parentElement===notes) return +e.target.dataset.page
    }
  }
}
