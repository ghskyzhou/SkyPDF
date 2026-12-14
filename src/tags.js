import './tags.css'

const colors=['#ff7951','#f2c453','#56d2ad','#63baff','#b99aff','#f68bb3']
const clamp=(v,min,max)=>Math.max(min,Math.min(v,max))
export function createTags(viewer,bus,rail,jump,notice) {
  const stage=viewer.container
  const root=document.querySelector('#rail')
  const menu=document.querySelector('#tagMenu')
  const dialog=document.querySelector('#tagEditor')
  const form=dialog.querySelector('form')
  const input=form.querySelector('textarea')
  const swatches=form.querySelector('fieldset')
  const remove=form.querySelector('#deleteTag')
  const list=document.createElement('div')
  list.className='tagList'
  root.append(list)
  let key,items=[],draft,located,highlightTimer,drag,scrollFrame
  const labels=['橙红','金黄','青绿','天蓝','紫色','粉色']
  colors.forEach((color,i)=>{
    const option=document.createElement('input')
    option.type='radio'
    option.name='color'
    option.value=color
    option.style.setProperty('--tag',color)
    option.setAttribute('aria-label',labels[i])
    swatches.append(option)
  })
  function edit(tag) {
    draft=tag
    menu.hidden=true
    rail.cancel()
    dialog.querySelector('h2').textContent=tag.id?'编辑标签':'在此处添加标签'
    remove.hidden=!tag.id
    input.value=tag.text
    input.setCustomValidity('')
    form.elements.color.value=tag.color
    dialog.showModal()
    input.focus()
  }
  function commit(next) {
    try { localStorage.setItem(key,JSON.stringify(next)) }
    catch {refresh();notice('无法保存标签，请检查浏览器存储空间');return}
    items=next
    dialog.close()
    refresh()
  }
  input.oninput=()=>input.setCustomValidity('')
  form.onsubmit=e=>{
    e.preventDefault()
    const text=input.value.trim()
    if(!text) {
      input.setCustomValidity('请填写标签内容')
      input.reportValidity()
      return
    }
    const tag={...draft,id:draft.id||crypto.randomUUID(),text,color:form.elements.color.value}
    commit([...items.filter(t=>t.id!==tag.id),tag])
  }
  form.querySelector('#cancelTag').onclick=()=>dialog.close()
  remove.onclick=()=>commit(items.filter(t=>t.id!==draft.id))
  stage.addEventListener('contextmenu',e=>{
    const page=e.target.closest('.page')
    if(!key || !page || e.shiftKey) return
    e.preventDefault()
    const pin=e.target.closest('.tagPin')
    if(pin) return edit(items.find(t=>t.id===pin.dataset.id))
    const rect=page.getBoundingClientRect()
    const x=clamp((e.clientX-rect.left-page.clientLeft)/page.clientWidth,0,1)
    const y=clamp((e.clientY-rect.top-page.clientTop)/page.clientHeight,0,1)
    const tag={n:+page.dataset.pageNumber,x,y,color:colors[0],text:''}
    menu.hidden=false
    menu.style.left=clamp(e.clientX,5,innerWidth-menu.offsetWidth-5)+'px'
    menu.style.top=clamp(e.clientY,5,innerHeight-menu.offsetHeight-5)+'px'
    menu.onclick=()=>edit(tag)
    menu.focus({preventScroll:true})
  },true)
  window.addEventListener('pointerdown',e=>{if(!menu.contains(e.target)) menu.hidden=true})
  stage.addEventListener('scroll',()=>menu.hidden=true,{passive:true})
  window.addEventListener('keydown',e=>{
    if(drag && e.key==='Escape') {e.preventDefault();finish(false);return}
    if(!menu.hidden && e.key==='Escape') {e.preventDefault();menu.hidden=true}
  },true)
  function place(pin,page,tag) {
    pin.style.left=tag.x*100+'%'
    pin.style.top=tag.y*100+'%'
    const space=(1-tag.x)*page.clientWidth
    pin.classList.toggle('reverse',space<Math.min(pin.firstChild.scrollWidth+20,158) && tag.x>.5)
  }
  function movePin() {
    const {pin,tag,x,y}=drag
    const frame=stage.getBoundingClientRect()
    const px=clamp(x,frame.left+1,frame.right-1)
    const py=clamp(y,frame.top+1,frame.bottom-1)
    const page=document.elementFromPoint(px,py)?.closest('.page') || viewer.getPageView(drag.next.n-1).div
    const rect=page.getBoundingClientRect()
    drag.next={...tag,n:+page.dataset.pageNumber,
      x:clamp((px-rect.left-page.clientLeft)/page.clientWidth,0,1),
      y:clamp((py-rect.top-page.clientTop)/page.clientHeight,0,1)}
    if(pin.parentNode!==page) page.append(pin)
    place(pin,page,drag.next)
    const dy=py<frame.top+22?-10:py>frame.bottom-22?10:0
    if(dy && !scrollFrame) scrollFrame=requestAnimationFrame(()=>{
      scrollFrame=0
      if(!drag) return
      const before=stage.scrollTop
      stage.scrollTop+=dy
      if(stage.scrollTop!==before) movePin()
    })
  }
  function finish(save) {
    if(!drag) return
    const {id,moved,tag,next}=drag
    drag=null
    cancelAnimationFrame(scrollFrame)
    scrollFrame=0
    stage.classList.remove('movingTag')
    if(stage.hasPointerCapture(id)) stage.releasePointerCapture(id)
    if(!save) { refresh();return }
    if(!moved) {edit(tag);return}
    commit(items.map(item=>item.id===tag.id?next:item))
  }
  stage.addEventListener('pointerdown',e=>{
    const pin=e.target.closest('.tagPin')
    if(!pin || drag || e.button!==0 || !e.isPrimary) return
    e.preventDefault()
    const tag=items.find(t=>t.id===pin.dataset.id)
    const r=pin.getBoundingClientRect()
    drag={pin,tag,next:tag,id:e.pointerId,startX:e.clientX,startY:e.clientY,
      dx:r.left+r.width/2-e.clientX,dy:r.top+r.height/2-e.clientY}
    stage.setPointerCapture(e.pointerId)
    stage.classList.add('movingTag')
    rail.cancel()
  })
  stage.addEventListener('pointermove',e=>{
    if(drag?.id!==e.pointerId) return
    if(!drag.moved && Math.hypot(e.clientX-drag.startX,e.clientY-drag.startY)<4) return
    drag.moved=true
    drag.x=e.clientX+drag.dx
    drag.y=e.clientY+drag.dy
    movePin()
  })
  stage.addEventListener('pointerup',e=>{if(drag?.id===e.pointerId) finish(true)})
  for(const type of ['pointercancel','lostpointercapture']) {
    stage.addEventListener(type,e=>{if(drag?.id===e.pointerId) finish(false)})
  }
  window.addEventListener('blur',()=>finish(false))
  function pins(n) {
    const el=viewer.getPageView(n-1)?.div
    if(!el) return
    el.querySelectorAll('.tagPin').forEach(pin=>{if(pin!==drag?.pin) pin.remove()})
    for(const tag of items) {
      if(tag.n!==n || tag.id===drag?.tag.id) continue
      const pin=document.createElement('button')
      pin.className='tagPin'
      pin.dataset.id=tag.id
      if(located===tag.id) pin.classList.add("located")
      pin.style.setProperty('--tag',tag.color)
      pin.title=tag.text+' · 拖动定位，点击编辑'
      const text=document.createElement('span')
      text.textContent=tag.text
      pin.append(text)
      pin.onclick=e=>{if(e.detail===0) edit(tag)}
      el.append(pin)
      place(pin,el,tag)
    }
  }
  bus.on('pagerendered',({pageNumber})=>{if(items.some(t=>t.n===pageNumber)) pins(pageNumber)})
  function go(tag) {
    rail.cancel()
    jump(tag.n)
    const el=viewer.getPageView(tag.n-1).div
    const frame=stage.getBoundingClientRect()
    const page=el.getBoundingClientRect()
    stage.scrollBy(page.left-frame.left+el.clientLeft+tag.x*el.clientWidth-frame.width/2,
      page.top-frame.top+el.clientTop+tag.y*el.clientHeight-frame.height*.38)
    clearTimeout(highlightTimer)
    stage.querySelector('.tagPin.located')?.classList.remove('located')
    located=tag.id
    pins(tag.n)
    highlightTimer=setTimeout(()=>{
      located=null
      stage.querySelector('.tagPin.located')?.classList.remove('located')
    },2000)
    stage.focus({preventScroll:true})
  }
  function markers() {
    list.replaceChildren()
    if(!key || !root.clientHeight) {rail.tags([],go);return}
    const ordered=[...items].sort((a,b)=>a.n-b.n || a.y-b.y)
    const groups=[]
    for(const tag of ordered) {
      const top=(tag.n-1+tag.y)*root.clientHeight/viewer.pdfDocument.numPages
      const last=groups.at(-1)
      if(last && top-last.top<10) last.tags.push(tag)
      else groups.push({top,tags:[tag]})
    }
    for(const entry of groups) {
      const {top,tags}=entry
      const group=document.createElement('div')
      entry.element=group
      group.className='tagGroup'
      group.style.top=top+'px'
      const tick=document.createElement('button')
      tick.className='tagTick'
      tick.setAttribute('aria-label',tags.map(t=>t.text).join(' · '))
      const pop=document.createElement('div')
      pop.className='tagPopup'
      const select=tag=>{
        rail.preview(tag.n)
        pop.style.setProperty('--move','0px')
        const r=pop.getBoundingClientRect()
        pop.style.setProperty('--move',Math.max(6-r.top,Math.min(0,innerHeight-6-r.bottom))+'px')
      }
      for(const tag of tags) {
        const bar=document.createElement('i')
        bar.style.background=tag.color
        tick.append(bar)
        const row=document.createElement('button')
        row.textContent=tag.text
        row.style.setProperty('--tag',tag.color)
        row.onpointerenter=()=>select(tag)
        row.onclick=()=>go(tag)
        pop.append(row)
      }
      tick.onpointerenter=()=>select(tags[0])
      tick.onfocus=()=>select(tags[0])
      tick.onclick=()=>go(tags[0])
      group.append(tick,pop)
      list.append(group)
    }
    rail.tags(groups,go)
  }
  for(const type of ['pointermove','pointerdown','pointerup','keydown']) {
    list.addEventListener(type,e=>e.stopPropagation())
  }
  list.addEventListener('wheel',e=>{if(!e.ctrlKey && !e.metaKey) e.stopPropagation()},{passive:true})
  list.onpointerleave=()=>rail.clearPreview()
  list.onfocusout=e=>{if(!list.contains(e.relatedTarget)) rail.clearPreview()}
  new ResizeObserver(markers).observe(root)
  function refresh() {
    stage.querySelectorAll('.tagPin').forEach(pin=>pin.remove())
    for(const n of new Set(items.map(t=>t.n))) pins(n)
    markers()
  }
  return {
    reset(id) {
      finish(false)
      menu.hidden=true
      dialog.close()
      clearTimeout(highlightTimer)
      located=null
      key=id?'skypdf:tags:'+id:null
      items=[]
      if(key) {
        try {
          items=JSON.parse(localStorage.getItem(key)||'[]').filter(t=>Number.isInteger(t.n)&&t.n>=1&&
            t.n<=viewer.pdfDocument.numPages && t.x>=0 && t.x<=1 && t.y>=0 && t.y<=1 &&
            typeof t.text==='string' && colors.includes(t.color))
        } catch {}
      }
      refresh()
    }
  }
}
