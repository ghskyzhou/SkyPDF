import './shelf.css'
import {createIcons,BookOpen,KeyRound,ArrowRight} from 'lucide'
createIcons({icons:{BookOpen,KeyRound,ArrowRight}})
const form=document.querySelector('form')
const key=document.querySelector('#key')
const error=document.querySelector('[role=alert]')
const button=form.querySelector('button')
fetch('/library/session').then(r=>{if(r.status===204) location.replace('/')}).catch(()=>{})
form.onsubmit=async event=>{
  event.preventDefault()
  error.textContent=''
  button.disabled=true
  try {
    const result=await fetch('/library/login',{method:'POST',headers:{'X-SkyPDF':'shelf'},body:key.value})
    key.value=''
    if(result.status===204) return location.replace('/')
    error.textContent=await result.text()
  } catch {error.textContent='连接失败，请稍后重试'}
  button.disabled=false
  key.focus()
}
