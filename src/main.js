// Both realms need the compatibility build. The worker uses Math.sumPrecise
// while constructing font tables, before the viewer receives any glyphs.
import {getDocument, GlobalWorkerOptions} from 'pdfjs-dist/legacy/build/pdf.mjs'
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import {PDFViewer, PDFLinkService, EventBus} from 'pdfjs-dist/legacy/web/pdf_viewer.mjs'
import 'pdfjs-dist/legacy/web/pdf_viewer.css'
import './style.css'
import {createMemory} from './memory.js'
import {createTags} from './tags.js'
import './reading.css'
import {createReading} from './reading.js'
import {createThumbnails} from './thumbnails.js'
import {createRail} from './rail.js'
import {BookFind,createSearch} from './search.js'
import {createIcons, FolderOpen, LockKeyhole, BookOpen, Palette, LayoutGrid, Undo2, Bookmark, ChevronLeft, ChevronRight, Minus, Plus, X} from 'lucide'

const $ = selector => document.querySelector(selector)
const icons = {FolderOpen, LockKeyhole, BookOpen, Palette, LayoutGrid, Undo2, Bookmark, ChevronLeft, ChevronRight, Minus, Plus, X}
createIcons({icons})
$('#close').onclick = () => $('dialog').close()

GlobalWorkerOptions.workerSrc = worker
// Keep TeX subset encodings tied to their PDF glyph outlines on desktop Linux.
// The text layer remains independent for selection and full-document search.
const linuxFonts=(navigator.userAgentData?.platform==='Linux' ||
  (/Linux/.test(navigator.platform) && !/Android/.test(navigator.userAgent)))
  ? {disableFontFace:true,useSystemFonts:false} : {}
const eventBus = new EventBus()
class ReadingLinks extends PDFLinkService {
  goToDestination(dest) {
    reading.remember()
    return super.goToDestination(dest)
  }
}
const linkService = new ReadingLinks({eventBus,externalLinkTarget:2})
const findController=new BookFind({eventBus,linkService})
const viewer = new PDFViewer({container:$('#stage'), eventBus, linkService,findController})
linkService.setViewer(viewer)
const page = $('#page')
const thumbs=createThumbnails(viewer,()=>{if($('#rail').classList.contains('near')) rail.draw()})
const rail = createRail($('#rail'), viewer, jump, thumbs)
const reading=createReading(viewer,rail,thumbs,jump)
const search=createSearch(findController,eventBus,viewer,rail,reading)
const memory=createMemory(viewer,eventBus,reading,notice)
const tags=createTags(viewer,eventBus,rail,jump,notice)
let active, pending, marks, timer
function notice(message, persistent=false) {
  clearTimeout(timer)
  $('#status').textContent = message
  $('#status').hidden = !message
  if (!persistent) timer = setTimeout(()=>$('#status').hidden=true,3500)
}
function updatePage() {
  if (!active) return
  const n = viewer.currentPageNumber
  rail.follow(n)
  page.value = n
  $('#prev').disabled = n <= (reading.mode==='spread'?2:1)
  $('#next').disabled = (reading.mode==='spread'?n+(n%2):n) >= viewer.pagesCount
  $('#mark').classList.toggle('active',marks.includes(n))
}
eventBus.on('pagechanging',updatePage)
eventBus.on('spreadmodechanged',updatePage)
eventBus.on('scalechanging',({scale})=>$('#fit').textContent=Math.round(scale*100)+'%')
eventBus.on('pagesinit',()=>{
  viewer.currentScaleValue = 'page-fit'
  memory.init(active.id)
  updatePage()
})
eventBus.on('pagerendered',({error})=>{if(error) notice('当前页渲染失败，请尝试其他页面')})

function jump(n,save=true) {
  if(save) reading.remember()
  viewer.scrollPageIntoView({pageNumber:n})
  updatePage()
}
function renderMarks() {
  reading.bookmarks(marks)
  updatePage()
}
$('#mark').onclick=()=>{
  const n=viewer.currentPageNumber
  marks=marks.includes(n)?marks.filter(p=>p!==n):[...marks,n].sort((a,b)=>a-b)
  renderMarks()
  try { localStorage.setItem(active.key,JSON.stringify(marks)) }
  catch { notice('浏览器禁止存储，书签仅在本次阅读中有效') }
}
function outline(items,rows,depth=0) {
  for(const item of items){
    if(item.dest) rows.push({depth,title:item.title,dest:item.dest})
    outline(item.items,rows,depth+1)
  }
}

async function indexOutline(doc,job,rows) {
  // Resolve named destinations and explicit page references in bounded batches.
  const headings=new Map()
  for(let i=0;i<rows.length;i+=16) {
    if(active!==job) return
    const batch=rows.slice(i,i+16)
    const results=await Promise.allSettled(batch.map(async ({dest})=>{
      const target=typeof dest==='string' ? await doc.getDestination(dest) : dest
      const ref=target?.[0]
      if(ref==null) return
      const index=Number.isInteger(ref) ? ref : await doc.getPageIndex(ref)
      return index+1
    }))
    results.forEach((result,k)=>{
      const n=result.value
      if(!Number.isInteger(n) || n<1 || n>doc.numPages) return
      const row=batch[k]
      if(!headings.has(n) || headings.get(n).depth>row.depth) headings.set(n,row)
    })
  }
  if(active===job) {
    rail.setHeadings(headings)
  }
}

function release(job) {
  if(!job) return
  job.printFrame?.remove()
  if(job.url.startsWith("blob:")) URL.revokeObjectURL(job.url)
  if(job.pdfUrl && job.pdfUrl!==job.url) URL.revokeObjectURL(job.pdfUrl)
  job.task.destroy().catch(console.warn)
}
// Use the open document's bytes even for signed URLs and extension file redirects.
async function outputPDF(job,print) {
  if(job.preparing) return
  job.preparing=true
  try {
    if(!job.pdfUrl) {
      const data=await job.doc.getData()
      if(job!==active) return
      job.pdfUrl=URL.createObjectURL(new Blob([data],{type:'application/pdf'}))
    }
    if(!print) {
      const link=document.createElement('a')
      link.href=job.pdfUrl
      link.download=job.name
      link.click()
      return
    }
    // Chrome prints the PDF in its own frame, including pages outside the viewport.
    job.printFrame?.remove()
    const frame=job.printFrame=document.createElement('iframe')
    frame.setAttribute('aria-hidden','true')
    frame.tabIndex=-1
    frame.style.cssText='position:fixed;left:-100vw;top:0;width:1px;height:1px;border:0'
    const fail=()=>{
      if(job!==active || job.printFrame!==frame) return
      frame.remove()
      notice('无法启动 PDF 打印，请用 Ctrl+S 下载后打印')
    }
    frame.onerror=fail
    frame.onload=()=>{
      if(job!==active || job.printFrame!==frame) return
      try {
        if(frame.contentDocument?.contentType!=='application/pdf') return fail()
        frame.contentWindow.addEventListener('afterprint',()=>setTimeout(()=>frame.remove(),500),{once:true})
        frame.contentWindow.print()
      } catch { fail() }
    }
    frame.src=job.pdfUrl
    document.body.append(frame)
  } catch {
    if(job===active) notice('无法读取原始 PDF，请检查文件是否可用')
  } finally {
    job.preparing=false
  }
}
function closeBook() {
  search.reset()
  memory.close()
  tags.reset()
  reading.reset()
  rail.reset()
  thumbs.reset()
  viewer.setDocument(null)
  linkService.setDocument(null)
  release(active)
  active=null
  document.title='SkyPDF · 本地 PDF 阅读器'
  $('header').hidden=false
  $('#reader').hidden=true
  $('#landing').hidden=false
}
function setLoading(job) {
  pending=job
  $('#file').disabled=!!job
  $('#loading').hidden=!job
  $('#landing').hidden=$('header').hidden=!!active&&!job
  $('#reader').hidden=!active||!!job
  if(!job) return
  notice('')
  document.body.classList.remove('drag')
  $('#loadName').textContent=job.name
  const ring=$('#loadRing')
  ring.removeAttribute('aria-valuenow')
  ring.style.removeProperty('--percent')
  $('#loadPercent').textContent=''
  let last=-1
  job.task.onProgress=({loaded,total})=>{
    if(job!==pending || !(total>0)) return
    const percent=Math.min(100,Math.floor(loaded/total*100))
    if(!Number.isFinite(percent)||percent<=last) return
    last=percent
    ring.setAttribute('aria-valuenow',percent)
    ring.style.setProperty('--percent',percent)
    $('#loadPercent').textContent=percent+'%'
  }
}
$('#exit').onclick=$('#home').onclick=()=>{
  release(pending)
  setLoading(null)
  closeBook()
  if(location.protocol==='chrome-extension:' && location.search) history.replaceState(null,'',location.pathname)
  notice('')
}
async function openFile(file,source) {
  if(!file||pending) return
  if(!source && !/\.pdf$/i.test(file.name) && file.type!=='application/pdf') return notice('请选择 PDF 文件')
  const url=source || URL.createObjectURL(file.type==='application/pdf'?file:file.slice(0,file.size,'application/pdf'))
  const base=new URL('./pdfjs/',document.baseURI).href
  const task=getDocument({
    url,withCredentials:!!source,isEvalSupported:false,...linuxFonts,
    cMapUrl:base+'cmaps/',cMapPacked:true,standardFontDataUrl:base+'standard_fonts/',
    wasmUrl:base+'wasm/',iccUrl:base+'iccs/'
  })
  const job={url,task,name:/\.pdf$/i.test(file.name)?file.name:file.name+'.pdf',pdfUrl:source?null:url}
  setLoading(job)
  task.onPassword=(submit,reason)=>{
    if(job!==pending) return
    const value=prompt(reason===2?'密码错误，请重新输入':'请输入 PDF 密码')
    if(value!==null) submit(value)
    else {setLoading(null);release(job);notice('')}
  }
  try {
    const doc=await task.promise
    if(job!==pending) return
    job.doc=doc
    closeBook()
    active=job
    job.id=doc.fingerprints[0]+':'+doc.numPages
    if(location.protocol==='chrome-extension:' && !source && location.search) history.replaceState(null,'',location.pathname)
    job.key='skypdf:marks:'+doc.fingerprints[0]
    marks=[]
    try {
      marks=JSON.parse(localStorage.getItem(job.key)||'[]').filter(n=>Number.isInteger(n)&&n>0&&n<=doc.numPages)
    } catch {}
    document.title=file.name+' · SkyPDF'
    $('header').hidden=true
    $('#count').textContent=doc.numPages
    $('#landing').hidden=true
    $('#reader').hidden=false
    viewer.setDocument(doc)
    thumbs.reset(doc)
    rail.reset(doc)
    tags.reset(job.id)
    reading.reset(doc)
    linkService.setDocument(doc)
    renderMarks()
    doc.getOutline().then(items=>{
      if(active!==job) return
      const rows=[]
      outline(items||[],rows)
      return indexOutline(doc,job,rows)
    }).catch(()=>{if(active===job) notice('无法读取目录')})
    setLoading(null)
    notice('')
  } catch(error) {
    if(job!==pending) return
    console.error(error)
    setLoading(null)
    if(active===job) closeBook()
    else release(job)
    notice(job.doc?'阅读器初始化失败，请刷新后重试':'无法打开文件，请检查 PDF 是否完整')
  }
}
$('#drop').onclick=$('#browse').onclick=()=>$('#file').click()
$('#file').onchange=e=>{openFile(e.target.files[0]);e.target.value=''}
window.ondragover=e=>{
  e.preventDefault()
  if(pending) e.dataTransfer.dropEffect='none'
  else document.body.classList.add('drag')
}
window.ondragleave=e=>{if(!e.relatedTarget)document.body.classList.remove('drag')}
window.ondrop=e=>{
  e.preventDefault()
  document.body.classList.remove('drag')
  openFile(e.dataTransfer.files[0])
}
$('#prev').onclick=()=>reading.turn(-1)
$('#next').onclick=()=>reading.turn(1)
$('#minus').onclick=()=>viewer.decreaseScale()
$('#plus').onclick=()=>viewer.increaseScale()
$('#fit').onclick=()=>viewer.currentScaleValue=viewer.currentScaleValue==='page-fit'?'page-width':'page-fit'
page.onfocus=()=>page.select()
page.onchange=()=>{
  const n=Number(page.value)
  if(Number.isInteger(n)&&n>0&&n<=viewer.pagesCount) jump(n)
  else {notice('请输入 1 到 '+viewer.pagesCount+' 的页码');updatePage()}
}
page.onkeydown=e=>{
  if(e.key==='Escape') updatePage()
  if(['Enter','Escape'].includes(e.key)) page.blur()
}
// Chrome treats Ctrl+wheel as browser zoom unless the wheel listener is non-passive.
window.addEventListener('wheel', e=>{
  if(pending || !active || !(e.ctrlKey || e.metaKey)) return
  e.preventDefault()
  if(!e.deltaY || reading.inAtlas || $('dialog[open]')) return
  const origin = $('#stage').contains(e.target) ? [e.clientX,e.clientY] : null
  viewer.updateScale({steps:Math.sign(-e.deltaY), origin, drawingDelay:120})
}, {passive:false})

window.addEventListener('keydown',e=>{
  if(pending) {
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='o') e.preventDefault()
    return
  }
  if(!active || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.defaultPrevented) return
  const key=e.key.toLowerCase()
  if(key==='f' && !$('dialog[open]')) {
    e.preventDefault()
    if(!e.repeat) search.open()
    return
  }
  if(key!=='s' && key!=='p') return
  e.preventDefault()
  if(!e.repeat) outputPDF(active,key==='p')
},true)

window.onkeydown=e=>{
  if(pending || $('dialog[open]') || e.altKey || e.defaultPrevented) return
  const key=e.key.toLowerCase()
  if(active && search.key(e,key)) {e.preventDefault();return}
  if(active && reading.inAtlas && !(e.ctrlKey||e.metaKey)) {
    if(reading.key(key)) e.preventDefault()
    return
  }
  if(e.ctrlKey||e.metaKey){
    if(active && ['+','=','-','_'].includes(key)){
      if(reading.inAtlas) return e.preventDefault()
      e.preventDefault()
      $(key==='-' || key==='_' ? '#minus' : '#plus').click()
      return
    }
    if(key==='o'){e.preventDefault();$('#file').click()}
    return
  }
  if(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
  if(key==='?') return $('dialog').showModal()
  if(!active) return
  if(e.repeat && ['m','b','escape'].includes(key)) return
  if(reading.key(key)){e.preventDefault();return}
  if(key==='g'){e.preventDefault();page.focus();return}
  const action={arrowleft:'#prev',arrowright:'#next',b:'#mark','+':'#plus','=':'#plus','-':'#minus'}[key]
  if(action){e.preventDefault();$(action).click()}
}

// Only the packaged extension accepts a redirected URL. A static site never
// fetches a document based on an untrusted URL parameter.
if(location.protocol==='chrome-extension:') {
  chrome.extension.isAllowedFileSchemeAccess(allowed=>{
    if(!allowed) {
      const hint=document.createElement('button')
      hint.className='fileAccess'
      hint.textContent='启用本地 PDF 自动打开 · 允许访问文件网址'
      hint.onclick=()=>chrome.tabs.create({url:'chrome://extensions/?id='+chrome.runtime.id})
      $('#landing').append(hint)
    }
  })
  if(location.search.startsWith('?src:')) {
    try {
      const source=new URL(location.search.slice(5))
      const local=source.protocol==='file:' && !source.hostname && /\.pdf$/i.test(source.pathname)
      if(!local && !['http:','https:'].includes(source.protocol)) throw Error()
      if(source.username || source.password) throw Error()
      const name=decodeURIComponent(source.pathname.split('/').pop()) || 'document.pdf'
      openFile({name},source.href)
    } catch { notice('无法识别 PDF 地址，请手动打开文件') }
  }
}

if(location.protocol!=='chrome-extension:') {
  const path=new URLSearchParams(location.search).get('book')
  if(path) {
    const back=()=>location.assign('./#'+encodeURIComponent(path.split('/').slice(0,-1).join('/')))
    $('#exit').onclick=$('#home').onclick=back
    openFile({name:path.split('/').pop()},new URL('./library/file?path='+encodeURIComponent(path),location.href).href)
  }
}

if(!pending) $('#landing').hidden=false
