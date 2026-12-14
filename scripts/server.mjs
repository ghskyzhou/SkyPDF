import {createServer} from 'node:http'
import {createReadStream} from 'node:fs'
import {extname,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {library} from './library.mjs'

const types={
  '.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript',
  '.mjs':'text/javascript','.wasm':'application/wasm','.svg':'image/svg+xml',
  '.ttf':'font/ttf','.txt':'text/plain'
}
function serve(req,res) {
  const path=req.url.split('?')[0]
  if(!['GET','HEAD'].includes(req.method)||!/^\/(?:(?:admin|shelf|index)\.html|LICENSE-[\w-]+\.txt|(?:assets|pdfjs)\/[\w./-]+)$/.test(path)||path.includes('..')) {
    res.writeHead(404)
    return res.end()
  }
  const stream=createReadStream(resolve('dist',path.slice(1)))
  res.setHeader('Content-Type',types[extname(path)]||'application/octet-stream')
  stream.on('error',()=>{
    if(!res.headersSent) res.writeHead(404)
    res.end()
  }).pipe(res)
}
export function shelfServer(root,config) {
  const handle=library(root,config)
  return createServer((req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Referrer-Policy','same-origin')
    handle(req,res,()=>serve(req,res)).catch(()=>{
      if(!res.headersSent) res.writeHead(500)
      res.end()
    })
  })
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const port=Number(process.env.PORT||8015)
  shelfServer().listen(port,'127.0.0.1',()=>console.log('SkyPDF http://127.0.0.1:'+port))
}
