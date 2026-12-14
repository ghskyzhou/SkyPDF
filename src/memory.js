export function createMemory(viewer,bus,reading,notice) {
  let key,ready=false,dirty=false,timer,initial,failed=false
  function flush() {
    clearTimeout(timer)
    if(!ready || !dirty || !viewer.pagesCount) return
    try {
      localStorage.setItem(key,JSON.stringify(reading.snapshot()))
      dirty=false
    } catch {
      if(!failed) notice('无法保存阅读位置，请检查浏览器存储空间')
      failed=true
    }
  }
  function changed() {
    if(!ready) return
    dirty=true
    clearTimeout(timer)
    timer=setTimeout(flush,180)
  }
  for(const name of ['pagechanging','scalechanging','scrollmodechanged','spreadmodechanged']) bus.on(name,changed)
  viewer.container.addEventListener('scroll',changed,{passive:true})
  window.addEventListener('pagehide',flush)
  document.addEventListener('visibilitychange',()=>{if(document.hidden) flush()})
  // Mixed-size books may acquire their final page dimensions after pagesinit.
  // Never reposition after the reader has already interacted.
  for(const event of ['pointerdown','keydown','wheel']) {
    window.addEventListener(event,()=>initial=null,{capture:true,passive:true})
  }
  bus.on('pagesloaded',()=>{
    if(ready && initial) {
      const state=initial
      initial=null
      reading.restore(state)
    }
  })
  return {
    init(id) {
      key='skypdf:position:'+id
      let state
      try { state=JSON.parse(localStorage.getItem(key)) } catch {}
      if(state && Number.isInteger(state.n) && state.n>=1 && state.n<=viewer.pagesCount &&
          ['scroll','single','spread'].includes(state.mode) && state.scale>0 && state.scale<=10 &&
          [state.scale,state.left,state.top].every(Number.isFinite)) {
        initial=state
        reading.restore(state)
      }
      ready=true
    },
    close() {
      flush()
      ready=dirty=failed=false
      initial=null
    }
  }
}
