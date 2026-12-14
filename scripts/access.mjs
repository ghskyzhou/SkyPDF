import {randomBytes,createHash,timingSafeEqual} from 'node:crypto'
import {readFileSync,existsSync} from 'node:fs'
import {parseEnv} from 'node:util'

export function settings() {
  const env=existsSync('.env')?parseEnv(readFileSync('.env','utf8')):{}
  return {key:process.env.KEY??env.KEY,origin:process.env.PUBLIC_ORIGIN??env.PUBLIC_ORIGIN}
}

const hash=value=>createHash('sha256').update(value).digest()
const lifetime=12*60*60
export function access({key,origin}) {
  const sessions=new Map(),attempts=new Map()
  if(origin) {
    const url=new URL(origin)
    if(url.protocol!=='https:'||url.origin!==origin) throw Error('PUBLIC_ORIGIN 应为 HTTPS 域名，不含末尾斜杠')
  }
  const name=origin?'__Host-skypdf':'skypdf_session'
  const cookie=(token,age)=>name+'='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+age+(origin?'; Secure':'')
  return async function authorize(req,res,pathname) {
    const host=req.headers.host
    const stop=(code,message='')=>{
      res.writeHead(code,{'Content-Type':'text/plain;charset=utf-8'})
      res.end(message)
      return null
    }
    const expected=origin||'http://'+host
    if(origin?host!==new URL(origin).host:!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) return stop(403,'访问域名未配置')
    if(req.headers.origin&&req.headers.origin!==expected) return stop(403,'禁止跨域访问')
    const now=Date.now()
    for(const [id,end] of sessions) if(end<=now) sessions.delete(id)
    const token=req.headers.cookie?.split(/;\s*/).find(c=>c.startsWith(name+'='))?.slice(name.length+1)
    const admin=sessions.has(token)
    if(req.method==='GET') {
      if(pathname==='/library/session') return stop(admin?204:200)
      return admin
    }
    if(req.method!=='POST'||req.headers['x-skypdf']!=='shelf'||req.headers.origin!==expected) return stop(403,'请求来源无效')
    if(pathname==='/library/login') {
      if(!key) return stop(503,'尚未配置管理员密钥')
      for(const [ip,value] of attempts) if(value.end<=now) attempts.delete(ip)
      const ip=origin&&req.headers['x-real-ip']||req.socket.remoteAddress
      const attempt=attempts.get(ip)||{count:0,end:now+60000}
      if(attempt.count>=6||attempts.size>=10000&&!attempts.has(ip)) return stop(429,'尝试次数过多，请稍后再试')
      attempt.count++
      attempts.set(ip,attempt)
      const chunks=[]
      let length=0
      for await(const chunk of req) {
        length+=chunk.length
        if(length>4096) return stop(413,'密钥过长')
        chunks.push(chunk)
      }
      if(!timingSafeEqual(hash(Buffer.concat(chunks)),hash(key))) return stop(401,'密钥不正确')
      attempts.delete(ip)
      sessions.delete(token)
      const id=randomBytes(32).toString('hex')
      sessions.set(id,Date.now()+lifetime*1000)
      res.setHeader('Set-Cookie',cookie(id,lifetime))
      return stop(204)
    }
    if(pathname==='/library/logout') {
      sessions.delete(token)
      res.setHeader('Set-Cookie',cookie('',0))
      return stop(204)
    }
    if(!admin) return stop(401,'请先登录管理员')
    return true
  }
}
