import {PDFFindController} from 'pdfjs-dist/legacy/web/pdf_viewer.mjs'
import './search.css'

export class BookFind extends PDFFindController {
  setDocument(doc) {
    this.hasText=false
    super.setDocument(doc)
  }
  match(query,content,index) {
    if(!this.hasText && /\S/.test(content)) this.hasText=true
    return super.match(query,content,index)
  }
  // PDF.js has next/previous but no public "select result on page" command.
  // Keep its navigation cursor aligned without re-running the whole search.
  selectPage(n) {
    const old=this.selected.pageIdx
    const pageIdx=n-1
    if(!this.pageMatches[pageIdx]?.length) return
    this._resumePageIdx=null
    Object.assign(this.selected,{pageIdx,matchIdx:0})
    Object.assign(this._offset,this.selected,{wrapped:false})
    this._scrollMatches=true
    this._linkService.page=n
    for(const pageIndex of new Set([old,pageIdx])) {
      if(pageIndex>=0) this._eventBus.dispatch('updatetextlayermatches',{source:this,pageIndex})
    }
  }
  scrollMatchIntoView({element,pageIndex,matchIndex}) {
    if(!this._scrollMatches || !element || this.selected.pageIdx!==pageIndex || this.selected.matchIdx!==matchIndex) return
    this._scrollMatches=false
    element.scrollIntoView({block:'center',inline:'nearest'})
  }
}

export function createSearch(controller,bus,viewer,rail,reading) {
  const bar=document.querySelector('#findBar')
  const input=bar.querySelector('input')
  const status=bar.querySelector('output')
  const [prev,next,close]=bar.querySelectorAll('button')
  let timer,frame,query='',saved=false

  function refresh() {
    frame=0
    if(!query) return
    const {pageIdx,matchIdx}=controller.selected
    let total=0,current=0,scanned=0
    controller.pageMatches.forEach((matches,index)=>{
      scanned++
      if(index===pageIdx) current=total+matchIdx+1
      total+=matches.length
    })
    rail.selectResult(pageIdx+1)
    const busy=scanned<viewer.pagesCount
    const empty=controller.hasText?'无匹配':'无可搜索文本'
    status.textContent=total ? (current || '–')+' / '+total+(busy?'…':'') : busy?'搜索中…':empty
    prev.disabled=next.disabled=!total
  }
  function choose(n) {
    controller.selectPage(n)
    input.focus({preventScroll:true})
  }
  bus.on('updatetextlayermatches',({source,pageIndex})=>{
    if(source!==controller || !query || controller.state?.query!==query) return
    if(pageIndex===-1) rail.clearResults()
    else {
      const count=controller.pageMatches[pageIndex]?.length
      if(count) rail.markResult(pageIndex+1,count,choose)
    }
    if(!frame) frame=requestAnimationFrame(refresh)
  })

  function clear() {
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    frame=timer=0
    if(query) {
      query=''
      // Invalidate a pending match before closing, even on the first page.
      bus.dispatch('find',{type:'reset',query:'',highlightAll:true})
      bus.dispatch('findbarclose',{})
    }
    rail.clearResults()
    status.textContent=''
    prev.disabled=next.disabled=true
  }
  function run(previous=false) {
    clearTimeout(timer)
    timer=0
    const value=input.value.trim()
    if(!value) return clear()
    if(!saved && viewer.pagesCount) { reading.remember();saved=true }
    const type=query===value?'again':'find'
    query=value
    bus.dispatch('find',{type,query,highlightAll:true,findPrevious:previous,caseSensitive:false,entireWord:false,matchDiacritics:false})
  }
  function changed(e) {
    clear()
    if(e.isComposing || !input.value.trim()) return
    status.textContent='搜索中…'
    timer=setTimeout(run,180)
  }
  function hide() {
    clear()
    bar.hidden=true
    saved=false
  }
  input.oninput=changed
  input.oncompositionend=changed
  prev.onclick=()=>run(true)
  next.onclick=()=>run()
  close.onclick=()=>{
    hide()
    rail.cancel()
    viewer.container.focus({preventScroll:true})
  }
  return {
    reset() { hide(); input.value='' },
    open() {
      if(reading.inAtlas) reading.key('escape')
      rail.cancel()
      bar.hidden=false
      input.focus({preventScroll:true})
      input.select()
      if(!query && !timer) run()
    },
    key(e,key) {
      if(e.isComposing) return false
      if(bar.hidden || reading.inAtlas) return false
      if(key==='escape') {close.click();return true}
      if(key==='f3' || (key==='enter' && (e.target===input || viewer.container.contains(e.target)))) {
        run(e.shiftKey)
        return true
      }
      return false
    }
  }
}
