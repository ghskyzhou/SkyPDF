import {ScrollMode,SpreadMode} from 'pdfjs-dist/legacy/web/pdf_viewer.mjs'

export function createReading(viewer,rail,thumbs,jump) {
  const $=s=>document.querySelector(s)
  const stage=$('#stage'), reader=$('#reader')
  const grid=$('#grid'), atlas=$('#atlas')
  const stack=[]
  let doc,marks=[],mode='scroll',turnTime=0
  const palette=$('#palette'), colors=$('#colors')
  function togglePalette(open) {
    palette.hidden=!open
    colors.setAttribute('aria-expanded',String(open))
    if(open) {
      rail.cancel()
      palette.querySelector('[aria-pressed=true]').focus()
    }
  }
  function setColor(name) {
    const options=Array.from(palette.children)
    if(!options.some(el=>el.dataset.color===name)) name='original'
    reader.dataset.color=name
    for(const option of options) option.setAttribute('aria-pressed',option.dataset.color===name)
    colors.title='页面配色 · '+palette.querySelector('[aria-pressed=true]').textContent
  }
  let preferred
  try { preferred=localStorage.getItem('skypdf:color') } catch {}
  setColor(preferred)
  colors.onclick=()=>togglePalette(palette.hidden)
  for(const option of palette.children) option.onclick=()=>{
    setColor(option.dataset.color)
    try { localStorage.setItem('skypdf:color',reader.dataset.color) } catch {}
    togglePalette(false)
    stage.focus({preventScroll:true})
  }
  document.addEventListener('pointerdown',e=>{
    if(!palette.hidden && !e.target.closest('#palette,#colors')) togglePalette(false)
  })
  palette.onfocusout=e=>{
    if(e.relatedTarget && !palette.contains(e.relatedTarget) && e.relatedTarget!==colors) togglePalette(false)
  }
  function snapshot() {
    const n=viewer.currentPageNumber
    const el=viewer.getPageView(n-1)?.div
    const offset=el?.isConnected ? el.getBoundingClientRect().top-stage.getBoundingClientRect().top : null
    return {n,mode,scale:viewer.currentScale,scaleValue:viewer.currentScaleValue,left:stage.scrollLeft,top:stage.scrollTop,offset}
  }
  function remember() {
    if(!doc || !viewer.pagesCount) return
    stack.push(snapshot())
    if(stack.length>32) stack.shift()
    $('#back').disabled=false
  }
  function restore(state) {
    if(!state) return
    rail.cancel()
    if(mode!==state.mode) setMode(state.mode)
    if(['page-width','page-fit'].includes(state.scaleValue)) viewer.currentScaleValue=state.scaleValue
    else viewer.currentScale=state.scale
    viewer.scrollPageIntoView({pageNumber:state.n})
    stage.scrollLeft=state.left
    const el=viewer.getPageView(state.n-1)?.div
    stage.scrollTop=state.top
    if(state.offset!==null && el?.isConnected) {
      stage.scrollTop+=el.getBoundingClientRect().top-stage.getBoundingClientRect().top-state.offset
    }
    viewer.update()
    stage.focus({preventScroll:true})
  }
  $('#back').onclick=()=>{
    restore(stack.pop())
    $('#back').disabled=!stack.length
  }

  // Preserve a stable page grid while materializing only the nearby bitmaps.
  const observer=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries) {
      if(!target.isConnected || atlas.hidden) continue
      const tile=target.firstElementChild
      thumbs.watch(+target.dataset.n,isIntersecting?tile:null)
      if(!isIntersecting) tile.replaceChildren()
    }
  },{root:grid,rootMargin:'260px'})
  function closeAtlas() {
    if(atlas.hidden) return
    observer.disconnect()
    thumbs.clearTiles()
    grid.replaceChildren()
    atlas.hidden=true
    $('#workspace').inert=false
    $('nav').inert=false
    stage.focus({preventScroll:true})
  }
  function overview() {
    if(!atlas.hidden) return closeAtlas()
    togglePalette(false)
    rail.cancel()
    atlas.hidden=false
    $('#workspace').inert=true
    $('nav').inert=true
    $('#atlas output').textContent=doc.numPages+' 页'
    const fragment=document.createDocumentFragment()
    const current=viewer.currentPageNumber
    for(let n=1;n<=doc.numPages;n++) {
      const tile=document.createElement('button')
      tile.dataset.n=n
      const heading=rail.headings.get(n)
      const label=document.createElement('span')
      label.textContent=[n,marks.includes(n)?'★':'',heading?.title].filter(Boolean).join('  ')
      tile.append(document.createElement('div'),label)
      tile.title=label.textContent
      if(n===current) tile.setAttribute('aria-current','page')
      if(heading) tile.classList.add('chapter')
      if(marks.includes(n)) tile.classList.add('marked')
      fragment.append(tile)
      observer.observe(tile)
    }
    grid.append(fragment)
    grid.children[current-1].scrollIntoView({block:'center'})
    grid.focus({preventScroll:true})
  }
  grid.onclick=e=>{
    const tile=e.target.closest('button')
    if(!tile) return
    const n=+tile.dataset.n
    closeAtlas()
    jump(n)
  }
  $('#overview').onclick=overview
  $('#dismiss').onclick=closeAtlas

  function setMode(next) {
    const n=viewer.currentPageNumber
    mode=reader.dataset.mode=next
    viewer.spreadMode=SpreadMode.NONE
    viewer.scrollMode=mode==='scroll'?ScrollMode.VERTICAL:ScrollMode.PAGE
    if(mode==='spread') viewer.spreadMode=SpreadMode.ODD
    viewer.currentScaleValue='page-fit'
    viewer.scrollPageIntoView({pageNumber:n})
    for(const button of document.querySelectorAll('#modes [data-mode]')) button.setAttribute('aria-pressed',button.dataset.mode===mode)
    stage.focus({preventScroll:true})
  }
  for(const button of document.querySelectorAll('#modes [data-mode]')) {
    button.onclick=()=>{
      if(button.dataset.mode!==mode) {remember();setMode(button.dataset.mode)}
    }
  }
  function turn(dir) {
    const n=viewer.currentPageNumber
    const next=mode==='spread' ? n-(n-1)%2+dir*2 : n+dir
    if(next>0 && next<=doc.numPages) jump(next,false)
  }
  stage.addEventListener('wheel',e=>{
    if(!doc || mode==='scroll' || e.ctrlKey || e.metaKey || !e.deltaY || Math.abs(e.deltaX)>Math.abs(e.deltaY)) return
    const down=e.deltaY>0
    const overflow=stage.scrollHeight-stage.clientHeight
    if(overflow>12 && (down?stage.scrollTop<overflow-2:stage.scrollTop>2)) return
    e.preventDefault()
    if(performance.now()-turnTime<160 || (e.deltaMode===0 && Math.abs(e.deltaY)<3)) return
    turnTime=performance.now()
    turn(down?1:-1)
  },{passive:false})
  let resized
  new ResizeObserver(()=>{
    clearTimeout(resized)
    resized=setTimeout(()=>{
      if(!doc || !viewer.pagesCount) return
      if(['page-fit','page-width'].includes(viewer.currentScaleValue)) viewer.currentScaleValue=viewer.currentScaleValue
    },170)
  }).observe(stage)

  return {
    snapshot,restore,remember,turn,
    get mode(){return mode},
    get inAtlas(){return !atlas.hidden},
    bookmarks(list){marks=list;rail.annotate(list)},
    reset(source) {
      closeAtlas()
      togglePalette(false)
      doc=source
      marks=[]
      stack.length=0
      $('#back').disabled=true
      mode=reader.dataset.mode='scroll'
      for(const b of document.querySelectorAll('#modes [data-mode]')) b.setAttribute('aria-pressed',b.dataset.mode===mode)
    },
    key(key) {
      if(key==='escape') {
        if(!palette.hidden) { togglePalette(false);colors.focus() }
        else if(!atlas.hidden) closeAtlas()
        else if(rail.exploring) rail.cancel()
        else $('#back').click()
      } else if(key==='m') overview()
      else if(!atlas.hidden) return false
      else if(['single','spread'].includes(mode) && ['pagedown','pageup'].includes(key)) turn(key==='pagedown'?1:-1)
      else return false
      return true
    }
  }
}
