import './shelf.css'
import {LogOut,Trash2} from 'lucide'
import {createIcons,BookOpen,Search,FolderPlus,Upload,ArrowUpDown,LayoutGrid,List,ChevronRight,Folder,Presentation,Files,Ellipsis,Pencil,FolderInput,Clock3,FileText} from 'lucide'
const icons={BookOpen,Search,FolderPlus,Upload,ArrowUpDown,LayoutGrid,List,ChevronRight,Folder,Presentation,Files,Ellipsis,Pencil,FolderInput,Clock3,FileText}
const $=s=>document.querySelector(s)
icons.LogOut=LogOut
icons.Trash2=Trash2
const search=$('#search'),menu=$('#menu'),dialog=$('dialog'),sort=$('.tools select')
const enc=encodeURIComponent
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const parent=id=>id.split('/').slice(0,-1).join('/')
const icon=name=>`<i data-lucide="${name}"></i>`
let root=[],all=[],path='',selected,drag,timer,expanded=false,listing=localStorage.shelfView==='list'
const find=id=>all.find(x=>x.id===id)
function notify(message) {
  clearTimeout(timer)
  $('output').textContent=message
  $('output').hidden=false
  timer=setTimeout(()=>$('output').hidden=true,3200)
}
function index(items) {
  for(const item of items) {
    all.push(item)
    if(item.children) {
      index(item.children)
      item.docs=item.children.flatMap(x=>x.docs||[x])
      item.time=item.docs.reduce((t,d)=>Math.max(t,d.time),0)
    }
  }
}
let admin=false,revision=0
function readonly() {
  revision++
  admin=false
  dialog.close()
  clear()
  render()
}
async function refresh() {
  const request=++revision
  try {
    const response=await fetch('./library/tree')
    if(!response.ok) throw Error()
    const data=await response.json()
    if(request!==revision) return
    const editing=response.headers.get('X-SkyPDF-Admin')==='1'
    if(editing===admin&&JSON.stringify(data)===snapshot) return
    if(admin&&!editing) {
      dialog.close()
      clear()
      notify('管理会话已结束，已切换到只读模式')
    }
    admin=editing
    snapshot=JSON.stringify(data)
    root=data
    all=[]
    index(root)
    render()
  } catch {notify('无法读取书架，请检查连接')}
}
let snapshot
async function change(action,params,body) {
  if(!admin) throw Error('当前为只读模式')
  const res=await fetch('./library/'+action+'?'+new URLSearchParams(params),{method:'POST',headers:{'X-SkyPDF':'shelf'},body})
  if(res.status===401) readonly()
  if(!res.ok) throw Error(await res.text())
  return res
}
$('#logout').onclick=async()=>{
  try {
    await change('logout',{})
    readonly()
    notify('已退出管理')
  } catch(e){notify(e.message)}
}
async function move(item,target,name=item.name) {
  if(target===parent(item.id)&&name===item.name) return
  try {
    await change('move',{path:item.id,target,name})
    await refresh()
    notify(name===item.name?'已移至 '+(target||'我的书架'):'已重命名')
  } catch(e){notify(e.message)}
}
const picture=item=>`<img draggable="false" loading="lazy" alt="" src="./library/cover?path=${enc(item.id)}&v=${item.cover??item.time}">`
document.addEventListener('error',e=>{
  if(!(e.target instanceof HTMLImageElement)) return
  const url=new URL(e.target.src)
  if(url.searchParams.has('fallback')) e.target.hidden=true
  else {
    url.searchParams.set('fallback','1')
    e.target.src=url.href
  }
},true)
function card(item,recent=false) {
  const {id,name,children,docs}=item
  const title=children?name:name.slice(0,-4)
  const kind=/ppt|slides/i.test(name)?2:/paper/i.test(name)?1:/book/i.test(name)?0:[...name].reduce((n,c)=>n+c.codePointAt(0),0)%5
  const symbol=children?['book-open','files','presentation','folder','folder'][kind]:'file-text'
  const detail=children?`${docs.length} 份 PDF`:item.size<1048576?Math.ceil(item.size/1024)+' KB':(item.size/1048576).toFixed(1)+' MB'
  const preview=children?`<div class="fan">${docs.slice(0,3).reverse().map(picture).join('')}</div><div class="pocket"></div>`:
    `<div class="cover">${icon('file-text')}${picture(item)}</div>`
  const href=children?'#'+enc(id):'./index.html?book='+enc(id)
  const actions=admin?`<button title="更多操作" aria-label="${escape(name)} 更多操作">${icon('ellipsis')}</button>`:''
  return `<article class="${children?'folder tone'+kind:'book'}" data-id="${enc(id)}" ${children?'data-target="'+enc(id)+'"':''} draggable="${admin}">
    <a draggable="false" href="${href}" title="${escape(id)}">${preview}
    <div class="info">${icon(symbol)}<div><strong>${escape(title)}</strong><small>${escape(recent?parent(id).replaceAll('/',' / ')||'我的书架':detail)}</small></div></div></a>
    ${actions}</article>`
}
function render() {
  $('.actions').hidden=!admin
  document.body.classList.toggle('editing',admin)
  sort.options[0].textContent=admin?'自定义排序':'默认排序'
  menu.hidden=true
  const current=find(path)
  if(path&&!current?.children) {location.hash='';return}
  const query=search.value.trim().toLowerCase()
  const items=query?all.filter(x=>x.name.toLowerCase().includes(query)):current?.children||root
  const folders=items.filter(i=>i.children),books=items.filter(i=>!i.children)
  const home=!query&&!path
  $('nav').innerHTML=home?'':`<a href="#" data-target="">我的书架</a>`+(path&&!query?path.split('/').slice(0,-1).map((name,i)=>{
    const id=enc(path.split('/').slice(0,i+1).join('/'))
    return icon('chevron-right')+`<a href="#${id}" data-target="${id}">${escape(name)}</a>`
  }).join(''):'')
  $('h1').textContent=query?'搜索结果':current?.name||'我的书架'
  $('#total').textContent=folders.length+' 个文件夹 · '+(query?books.length:all.filter(x=>!x.children&&(!path||x.id.startsWith(path+'/'))).length)+' 份 PDF'
  document.body.classList.toggle('rows',listing)
  $('#list').classList.toggle('active',listing)
  $('#grid').classList.toggle('active',!listing)
  const order=JSON.parse(localStorage['shelf:'+path]||'[]')
  function compare(a,b) {
    if(sort.value==='time') return b.time-a.time
    if(sort.value==='order') {
      const rank=x=>order.includes(x.id)?order.indexOf(x.id):Infinity
      if(rank(a)!==rank(b)) return rank(a)-rank(b)
    }
    return a.name.localeCompare(b.name,'zh',{numeric:true})
  }
  $('#folders').innerHTML=folders.sort(compare).map(x=>card(x)).join('')
  const recent=home&&!books.length&&all.some(x=>!x.children)
  const docs=recent?all.filter(x=>!x.children).sort((a,b)=>b.time-a.time):books.sort(compare)
  $('#books').innerHTML=(recent?`<div class="sectionTitle">${icon('clock-3')}最近修改<button id="more">${expanded?'收起':'查看全部'}${icon('chevron-right')}</button></div>`:folders.length&&books.length?'<div class="sectionTitle">PDF 文件</div>':'')+
    docs.slice(0,recent&&!expanded?6:undefined).map(x=>card(x,recent||!!query)).join('')
  if($('#more')) {
    $('#more').hidden=docs.length<=6
    $('#more').onclick=()=>{expanded=!expanded;render()}
  }
  $('#empty').hidden=!!items.length
  $('#empty').textContent=query?'没有找到匹配的文件或文件夹':admin?'拖放 PDF 到这里，或新建文件夹':'这里暂时没有文件'
  createIcons({icons})
}
function navigate() {
  try {path=decodeURIComponent(location.hash.slice(1))} catch {path=''}
  search.value=''
  expanded=false
  if(snapshot) render()
  scrollTo(0,0)
}
window.onhashchange=navigate
navigate()
refresh()
window.onfocus=refresh
window.onpageshow=e=>{if(e.persisted) refresh()}
setInterval(()=>{if(!document.hidden&&!drag&&!dialog.open&&menu.hidden) refresh()},5000)
search.oninput=render
sort.onchange=render
for(const view of ['grid','list']) $('#'+view).onclick=()=>{
  localStorage.shelfView=view
  listing=view==='list'
  render()
}
window.onkeydown=e=>{
  if(dialog.open) return
  if(e.key==='/'&&document.activeElement!==search) {e.preventDefault();search.focus()}
  if(e.key==='Escape') {menu.hidden=true;search.value='';search.blur();render()}
}
let menuScrollY
document.onclick=e=>{
  const btn=e.target.closest('article button')
  menu.hidden=!btn
  if(!btn) return
  selected=find(decodeURIComponent(btn.closest('article').dataset.id))
  menuScrollY=scrollY
  $('#delete span').textContent=selected.children?'删除文件夹':'删除 PDF'
  const rect=btn.getBoundingClientRect()
  menu.style.left=Math.max(8,rect.right-menu.offsetWidth)+'px'
  menu.style.top=Math.min(innerHeight-menu.offsetHeight-8,rect.bottom)+'px'
}
window.onscroll=()=>{if(scrollY!==menuScrollY) menu.hidden=true}
async function edit(action) {
  if(!admin) return
  const item=selected,input=$('dialog input'),select=$('dialog select')
  const deleting=action==='delete'
  let summary
  if(deleting&&item.children) {
    try {
      const response=await change('folder-summary',{path:item.id})
      summary=await response.json()
    } catch(e){return notify(e.message)}
    if(!admin||selected!==item||dialog.open) return
  }
  $('dialog h2').textContent={mkdir:'新建文件夹',rename:'重命名',move:'移动到',delete:summary?'删除文件夹？':'删除 PDF？'}[action]
  $('#warning span').textContent=!summary?'将从磁盘永久删除以下文件，无法撤销。同名封面图片会保留。':
    summary.files||summary.folders?
      `文件夹内共有 ${summary.files} 个文件、${summary.folders} 个子文件夹。确认后，文件夹及其全部内容将从磁盘永久删除，无法撤销。`:
      '这是一个空文件夹。确认后将从磁盘永久删除。'
  $('#warning').hidden=!deleting
  $('#warning strong').textContent=deleting?item.id:''
  $('dialog button[type=submit]').textContent=deleting?'永久删除':'确定'
  input.disabled=input.hidden=action==='move'||deleting
  select.hidden=action!=='move'
  input.value=action==='rename'?(item.children?item.name:item.name.slice(0,-4)):''
  if(action==='move') {
    select.replaceChildren(new Option('我的书架',''))
    for(const x of all) if(x.children&&x!==item&&!x.id.startsWith(item.id+'/')) select.add(new Option(x.id,x.id))
    select.value=parent(item.id)
  }
  dialog.showModal()
  if(!input.hidden) input.select()
  $('form').onsubmit=async e=>{
    e.preventDefault()
    const name=input.value.trim()
    if(!input.hidden&&!name) return
    dialog.close()
    if(action==='move') return move(item,select.value)
    if(action==='rename') return move(item,parent(item.id),item.children?name:name+'.pdf')
    try {
      if(deleting) {
        if(summary) await change('delete-folder',{path:item.id,version:summary.version})
        else await change('delete',{path:item.id,time:item.time,size:item.size})
        notify('已删除 '+item.name)
        return refresh()
      }
      await change('mkdir',{path,name})
      search.value=''
      await refresh()
    } catch(e){
      if(deleting) await refresh()
      notify(e.message)
    }
  }
}
$('dialog button').onclick=()=>dialog.close()
for(const action of ['mkdir','rename','move','delete']) $('#'+action).onclick=()=>edit(action)
async function upload(files,target) {
  const errors=[]
  for(const file of files) {
    try {await change('upload',{path:target,name:file.name},file)}
    catch(e){errors.push(file.name+' · '+e.message)}
  }
  await refresh()
  notify(errors.join('，')||'已导入 '+files.length+' 份 PDF')
}
$('#add').onclick=()=>$('#input').click()
$('#input').onchange=e=>{upload([...e.target.files],path);e.target.value=''}
document.ondragstart=e=>{
  if(!admin) return
  const el=e.target.closest('article')
  if(!el) return
  drag=find(decodeURIComponent(el.dataset.id))
  e.dataTransfer.setData('text/plain',drag.id)
  e.dataTransfer.effectAllowed='move'
  requestAnimationFrame(()=>el.classList.add('dragging'))
}
function destination(e) {
  const el=e.target.closest('[data-target],article')
  if(!el) return {}
  const rect=el.getBoundingClientRect()
  const edge=listing?(e.clientY-rect.top)/rect.height:(e.clientX-rect.left)/rect.width
  if(el.hasAttribute('data-target')&&(!drag?.children||!el.dataset.id||edge>.22&&edge<.78)) return {el,target:decodeURIComponent(el.dataset.target)}
  if(drag&&el.dataset.id&&!search.value.trim()&&parent(drag.id)===path) {
    const other=find(decodeURIComponent(el.dataset.id))
    if(other!==drag&&parent(other.id)===path&&!!drag.children===!!other.children) return {el,other,after:edge>.5}
  }
  return {}
}
function clear() {
  document.querySelectorAll('.over,.before,.after,.dragging').forEach(el=>el.classList.remove('over','before','after','dragging'))
  drag=null
}
document.ondragover=e=>{
  e.preventDefault()
  if(!admin) {e.dataTransfer.dropEffect='none';return}
  document.querySelectorAll('.over,.before,.after').forEach(el=>el.classList.remove('over','before','after'))
  const {el,other,after}=destination(e)
  el?.classList.add(other?after?'after':'before':'over')
}
document.ondragend=clear
document.ondragleave=e=>{if(!e.relatedTarget) document.querySelector('.over')?.classList.remove('over')}
document.ondrop=e=>{
  e.preventDefault()
  if(!admin) return
  const {el,target,other,after}=destination(e),item=drag
  clear()
  if(e.dataTransfer.files.length) return upload([...e.dataTransfer.files],target??path)
  if(!item) return
  if(target!==undefined) return move(item,target)
  if(other) {
    const ids=[...document.querySelectorAll('article')].map(x=>decodeURIComponent(x.dataset.id)).filter(id=>parent(id)===path&&id!==item.id)
    ids.splice(ids.indexOf(other.id)+Number(after),0,item.id)
    localStorage['shelf:'+path]=JSON.stringify(ids)
    sort.value='order'
    render()
  }
}
