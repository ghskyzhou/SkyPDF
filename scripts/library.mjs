import {existsSync, mkdirSync, readdirSync, lstatSync, renameSync, createReadStream, unlinkSync, rmdirSync} from 'node:fs'
import {open} from 'node:fs/promises'
import {join,resolve,extname,basename,dirname} from 'node:path'
import {randomUUID,createHash} from 'node:crypto'
import {createCanvas} from '@napi-rs/canvas'
import {pathToFileURL} from 'node:url'
import {access,settings} from './access.mjs'

const pdf=name=>/\.pdf$/i.test(name)
const picture=name=>/\.(png|jpe?g|webp)$/i.test(name)
const stem=name=>name.slice(0,-extname(name).length)
function check(condition,message='路径无效') {
  if(!condition) throw new Error(message)
}
function valid(name) {
  return name && !/^[.]|[. ]$|[<>:"/\\|?*\x00-\x1f]|^(con|prn|aux|nul|lpt\d|com\d)(\.|$)/i.test(name)
}
const assets=resolve('public/pdfjs')+'/'
async function thumbnail(file) {
  const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs')
  const task=getDocument({url:pathToFileURL(file),isEvalSupported:false,cMapUrl:assets+'cmaps/',
    cMapPacked:true,standardFontDataUrl:assets+'standard_fonts/',wasmUrl:assets+'wasm/'})
  try {
    const page=await (await task.promise).getPage(1)
    const {width,height}=page.getViewport({scale:1})
    const viewport=page.getViewport({scale:Math.min(470/width,620/height)})
    const canvas=createCanvas(Math.ceil(viewport.width),Math.ceil(viewport.height))
    await page.render({viewport,canvasContext:canvas.getContext('2d')}).promise
    return canvas.toBuffer('image/jpeg',90)
  } finally {await task.destroy()}
}

export function library(root=resolve('files'),config=settings()) {
  const authorize=access(config)
  const cache=new Map()
  function disk(path) {
    let file=root
    check(lstatSync(file).isDirectory())
    if(path) for(const name of path.split('/')) {
      check(valid(name))
      file=join(file,name)
      check(!lstatSync(file).isSymbolicLink())
    }
    return file
  }
  function covers(file) {
    const dir=dirname(file)
    return readdirSync(dir).filter(n=>picture(n)&&stem(n)===stem(basename(file))&&lstatSync(join(dir,n)).isFile())
  }
  function scan(path='') {
    const list=[]
    const dir=disk(path),names=readdirSync(dir)
    const images=new Map()
    for(const name of names) if(picture(name)) {
      const info=lstatSync(join(dir,name))
      if(info.isFile()&&!images.has(stem(name))) images.set(stem(name),info.mtimeMs)
    }
    for(const name of names) {
      if(!valid(name)) continue
      const id=path?path+'/'+name:name
      const info=lstatSync(join(root,id))
      if(info.isDirectory()) list.push({id,name,children:scan(id)})
      if(info.isFile()&&pdf(name)) list.push({id,name,size:info.size,time:info.mtimeMs,cover:images.get(stem(name))})
    }
    return list
  }
  function folderDeletion(path,dir) {
    check(path&&dir!==root&&lstatSync(dir).isDirectory(),'请选择书架内的文件夹')
    const hash=createHash('sha256'),entries=[]
    let folders=0,files=0
    // Include hidden files and covers. Never follow links or remove unlisted additions.
    function visit(file) {
      const info=lstatSync(file)
      const directory=info.isDirectory()
      hash.update(JSON.stringify([file,info.ino,info.mode,info.size,info.mtimeMs,info.ctimeMs]))
      if(directory) {
        if(file!==dir) folders++
        for(const name of readdirSync(file).sort()) visit(join(file,name))
      } else files++
      entries.push({file,directory})
    }
    visit(dir)
    const version=hash.digest('hex')
    return {
      summary:{folders,files,version},
      remove(confirmed) {
        check(confirmed===version,'文件夹内容已变更，请重新确认删除')
        for(const {file,directory} of entries) {
          if(directory) rmdirSync(file)
          else unlinkSync(file)
        }
      }
    }
  }
  function move(path,target,name) {
    const file=disk(path),dir=disk(target)
    const folder=lstatSync(file).isDirectory()
    check(path&&valid(name)&&lstatSync(dir).isDirectory()&&(folder||pdf(path)&&pdf(name)))
    const dest=join(dir,name)
    check(!existsSync(dest),'已存在同名项目')
    check(!folder||!(target===path||target.startsWith(path+'/')),'无法移动到自身或子目录')
    const pairs=[[file,dest]]
    if(!folder) {
      const images=covers(file)
      check(!covers(dest).length,'目标已有同名封面')
      for(const image of images) pairs.push([join(file,'..',image),join(dir,stem(name)+extname(image))])
    }
    const done=[]
    try {
      for(const pair of pairs) {
        renameSync(...pair)
        done.push(pair)
      }
    } catch(error) {
      for(const [from,to] of done.reverse()) renameSync(to,from)
      throw error
    }
  }
  async function upload(req,dir,name) {
    check(valid(name)&&pdf(name),'请选择 PDF')
    const file=join(dir,name)
    const temp=join(dir,'.'+randomUUID()+'.upload')
    const handle=await open(temp,'wx')
    try {
      let head=''
      for await(const chunk of req) {
        if(head.length<1024) head+=chunk.subarray(0,1024).toString('latin1')
        await handle.writeFile(chunk)
      }
      check(head.includes('%PDF-'),'无效的 PDF')
      await handle.close()
      check(!existsSync(file),'已存在同名项目')
      renameSync(temp,file)
    } catch(error) {
      await handle.close()
      unlinkSync(temp)
      throw error
    }
  }
  return async (req,res,next)=>{
    res.setHeader('X-Frame-Options','SAMEORIGIN')
    if(/^\/admin\/(?:\?|$)/.test(req.url)) {
      res.writeHead(302,{Location:'/admin'})
      return res.end()
    }
    if(/^\/admin(?:\?|$)/.test(req.url)) req.url='/admin.html'
    if(req.url==='/'||req.url.startsWith('/?')) req.url='/shelf.html'+req.url.slice(1)
    if(!req.url.startsWith('/library/')) return next()
    const {pathname,searchParams:q}=new URL(req.url,'http://localhost')
    const path=q.get('path')||'',name=q.get('name')
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    try {
      const admin=await authorize(req,res,pathname)
      if(admin===null) return
      if(req.method==='GET'&&pathname==='/library/tree') {
        res.setHeader('X-SkyPDF-Admin',admin?'1':'0')
        res.setHeader('Content-Type','application/json')
        return res.end(JSON.stringify(scan()))
      }
      const file=disk(path)
      if(req.method==='GET'&&pdf(path)&&lstatSync(file).isFile()) {
        if(pathname==='/library/file') {
          res.setHeader('Content-Type','application/pdf')
          res.setHeader('Content-Length',lstatSync(file).size)
          return createReadStream(file).on('error',()=>res.destroy()).pipe(res)
        }
        if(pathname==='/library/cover') {
          const image=covers(file)[0]
          if(image&&!q.has('fallback')) {
            res.setHeader('Content-Type','image/'+extname(image).slice(1).toLowerCase().replace(/^jpg$/,'jpeg'))
            return createReadStream(join(file,'..',image)).on('error',()=>res.destroy()).pipe(res)
          }
          const key=file+':'+lstatSync(file).mtimeMs
          if(!cache.has(key)) {
            if(cache.size>=100) cache.delete(cache.keys().next().value)
            cache.set(key,thumbnail(file).catch(error=>{cache.delete(key);throw error}))
          }
          res.setHeader('Content-Type','image/jpeg')
          return res.end(await cache.get(key))
        }
      }
      check(req.method==='POST'&&admin)
      if(pathname==='/library/move') move(path,q.get('target')||'',name)
      else if(pathname==='/library/mkdir'&&valid(name)) mkdirSync(join(file,name))
      else if(pathname==='/library/upload') await upload(req,file,name)
      else if(pathname==='/library/folder-summary') {
        const {summary}=folderDeletion(path,file)
        res.setHeader('Content-Type','application/json')
        return res.end(JSON.stringify(summary))
      }
      else if(pathname==='/library/delete-folder') {
        folderDeletion(path,file).remove(q.get('version'))
      }
      else if(pathname==='/library/delete') {
        const info=lstatSync(file)
        check(pdf(path)&&info.isFile(),'只能删除 PDF 文件')
        check(q.get('time')===String(info.mtimeMs)&&q.get('size')===String(info.size),'文件已变更，请刷新后重试')
        unlinkSync(file)
        cache.delete(file+':'+info.mtimeMs)
      }
      else throw new Error('请求无效')
      res.end()
    } catch(error) {
      res.writeHead(400,{'Content-Type':'text/plain;charset=utf-8'})
      res.end(error.code==='EEXIST'?'已存在同名项目':error.code||req.method==='GET'?'操作失败，请检查文件是否存在或被占用':error.message)
    }
  }
}
