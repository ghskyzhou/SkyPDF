import {mkdirSync} from 'node:fs'
import {PDFDocument,PDFName,PDFString,StandardFonts,rgb} from 'pdf-lib'
import {chromium} from 'playwright-core'
import {preview} from 'vite'

// A small original textbook fixture. Screenshots use the built reader without UI overrides.
const chapters=['Graphs and Networks','Exploring a Graph','Shortest Paths','Directed Graphs','Cycles and Cuts','Planar Graphs','Spanning Trees','Network Flows','Graph Coloring','Random Walks','Matching','Exercises']
const book=await PDFDocument.create()
const [sans,bold,serif,italic]=await Promise.all(['Helvetica','HelveticaBold','TimesRoman','TimesRomanItalic'].map(f=>book.embedFont(StandardFonts[f])))
const color=h=>rgb(...h.match(/../g).map(x=>parseInt(x,16)/255))
const navy=color('123147'),teal=color('007975'),orange=color('db5421'),muted=color('4b6874'),paper=color('eff5f4'),white=color('ffffff')
const points=[[82,0],[170,74],[170,-74],[268,0],[370,74],[370,-74],[458,0]]
const edges=[[0,1,2],[0,2,5],[1,2,4],[1,3,2],[2,3,3],[1,4,7],[2,5,5],[3,4,3],[3,5,1],[4,5,4],[4,6,3],[5,6,2]]
const units=['A worked example','Two routes','Edge weights','Review questions']
for(let n=1;n<=chapters.length*4;n++) {
  const page=book.addPage([540,710])
  const ch=Math.ceil(n/4),part=(n-1)%4,title=chapters[ch-1]
  const text=(s,x,y,size,font=serif,ink=navy)=>page.drawText(s,{x,y,size,font,color:ink})
  const line=(x,y,a,b,ink,width=1)=>page.drawLine({start:{x,y},end:{x:a,y:b},color:ink,thickness:width})
  const box=(x,y,width,height,ink)=>page.drawRectangle({x,y,width,height,color:ink})
  const accent=[teal,navy,orange,teal][ch%4]
  if(n===1 || (part===0 && ch%2===0)) {
    box(0,0,540,710,n===1?navy:teal)
    text(n===1?'FIELD NOTES   /   DISCRETE MATHEMATICS':'CHAPTER   '+String(ch).padStart(2,'0'),42,622,12,bold,white)
    text(n===1?'Graph Theory':title,40,532,44,serif,white)
    const ring=Array.from({length:14},(_,i)=>[270+175*Math.sin(i*Math.PI/7),272+175*Math.cos(i*Math.PI/7)])
    for(const [i,[x,y]] of ring.entries()) {
      for(const step of [1,Math.min(ch+2,6),7]) line(x,y,...ring[(i+step)%14],color('81c2b7'),1.8)
    }
    for(const [i,[x,y]] of ring.entries()) page.drawCircle({x,y,size:10,color:i%3?white:orange})
    continue
  }
  text('GRAPH THEORY    /    FIELD NOTES',42,673,9,bold,muted)
  text(String(n).padStart(2,'0'),483,673,10,bold)
  line(42,658,498,658,navy)
  text('CHAPTER   '+String(ch).padStart(2,'0'),42,612,11,bold,accent)
  text(part?units[part]:title,40,562,39,serif)
  const tree=ch===7
  const lines=tree?['A spanning tree connects every vertex without forming a cycle.',
    'For seven vertices we need exactly six edges.']:
    ['A path is a sequence of vertices joined by edges. In a weighted graph,',
     'its length is the sum of the weights along the route.']
  lines.forEach((s,i)=>text(s,42,519-21*i,15))
  if(part===2) {
    text('Table of edge weights',42,432,18,bold)
    for(let i=0;i<8;i++) for(let j=0;j<8;j++) {
      const w=edges.find(([a,b])=>a===Math.min(i,j)-1 && b===Math.max(i,j)-1)?.[2]
      const x=48+55*j,y=364-37*i
      box(x,y,53,35,!i||!j?navy:w?color('b5e0da'):paper)
      text(i*j?String(w||'-'):' ABCDEFG'[i+j],x+22,y+12,14,bold,i*j?navy:white)
    }
    continue
  }
  if(part===3) {
    const questions=['Which vertices are adjacent to D?','What is the length of A–C–F–G?',
      'Can a shortest path visit the same vertex twice?','How many edges does a spanning tree need?']
    questions.forEach((question,i)=>{
      const y=418-i*88
      text('0'+(i+1),42,y,14,bold,accent)
      text(question,86,y,16)
      line(86,y-44,495,y-44,muted,.6)
    })
    box(42,44,456,52,paper)
    text('Try each question before looking back at the diagram.',58,65,14,italic)
    continue
  }
  const cy=348
  box(42,cy-116,456,232,paper)
  const active=tree?[0,1,3,7,8,11]:part===1?[0,5,10]:[0,3,8,11]
  const chosen=new Set()
  for(const j of edges.keys()) {
    const [a,b,w]=edges[j], [x,y]=points[a],[u,v]=points[b]
    const lit=active.includes(j)
    if(lit) {chosen.add(a);chosen.add(b)}
    line(x,y+cy,u,v+cy,lit?orange:color('91acb2'),lit?3:1.3)
    const px=(x+u)/2,py=(y+v)/2+cy
    page.drawCircle({x:px,y:py,size:9,color:paper})
    text(String(w),px-3,py-4,11,bold,lit?orange:muted)
  }
  points.forEach(([x,y],i)=>{
    page.drawCircle({x,y:y+cy,size:16,color:chosen.has(i)?navy:teal})
    text('ABCDEFG'[i],x-4.8,cy+y-4.6,13,bold,white)
  })
  const note=tree?'A tree on seven vertices.':part===1?'The upper route has length 12.':'The highlighted path has length 7.'
  text('FIG. '+ch+'.'+(part+1),42,cy-139,10,bold,accent)
  text(note,109,cy-140,13,italic)
  const y=163
  text(tree?'Counting edges':part===1?'Fewer edges, higher cost':'Reading the weights',42,y,18,bold)
  const body=tree?['Start with seven isolated vertices. Each new edge joins two components.',
    'After six such steps only one component remains.']:
    ['Compare A–B–E–G with A–B–D–F–G. The first path takes just three',
     'steps but costs 12. The second takes four steps and costs only 7.']
  body.forEach((s,i)=>text(s,42,y-28-i*20,14))
  line(42,74,498,74,accent,1.3)
  text('EXERCISE',42,48,10,bold,accent)
  text(tree?'Which edge can you remove after adding EF?':'How does the answer change if DF costs 6?',115,47,13,italic)
}
const ctx=book.context,root=ctx.nextRef(),refs=chapters.map(()=>ctx.nextRef())
ctx.assign(root,ctx.obj({Type:'Outlines',First:refs[0],Last:refs.at(-1),Count:refs.length}))
book.catalog.set(PDFName.of('Outlines'),root)
refs.forEach((ref,i)=>ctx.assign(ref,ctx.obj({
  Parent:root,Title:PDFString.of((i+1)+'. '+chapters[i]),Dest:[book.getPage(i*4).ref,'Fit'],
  ...(i?{Prev:refs[i-1]}:{}),...(refs[i+1]?{Next:refs[i+1]}:{})
})))
const server=await preview({preview:{host:'127.0.0.1',port:4199}})
const browser=await chromium.launch({channel:'chrome'})
try {
  mkdirSync('docs/images',{recursive:true})
  const p=await browser.newPage({viewport:{width:1440,height:900}})
  p.setDefaultTimeout(12000)
  const shot=async name=>p.screenshot({path:'docs/images/'+name+'.png',animations:'disabled'})
  const go=async n=>{
    await p.fill('#page',String(n))
    await p.press('#page','Enter')
    await p.waitForSelector('[data-page-number="'+n+'"][data-loaded=true] canvas')
  }
  async function tag(n,caption,color) {
    await go(n)
    await p.locator('[data-page-number="'+n+'"]').click({button:'right',position:{x:355,y:196}})
    await p.click('#tagMenu')
    await p.fill('#tagEditor textarea',caption)
    await p.locator('#tagEditor input').nth(color).check()
    await p.click('#saveTag')
  }
  await p.goto(server.resolvedUrls.local[0]+'index.html')
  await p.setInputFiles('#file',{name:'Graph Theory.pdf',mimeType:'application/pdf',buffer:Buffer.from(await book.save())})
  await p.waitForSelector('.page[data-loaded=true] canvas')
  await p.click('[data-mode=spread]')
  await tag(15,'复习 · 有向图',3)
  await tag(35,'期末复习',4)
  await tag(9,'最短路径',0)
  await p.click('#mark')
  await p.mouse.move(1398,460)
  await p.hover('#spine .chapters [data-page="25"]')
  await p.waitForSelector('#peek canvas')
  await p.waitForTimeout(350)
  await shot('book-map')
  await p.mouse.move(600,410)
  await p.keyboard.press('Control+f')
  await p.fill('#query','A path')
  await p.waitForSelector('.highlight.selected')
  await p.waitForFunction(()=>!document.querySelector('#findBar output').textContent.includes('…'))
  await shot('search')
  await p.keyboard.press('Escape')
  await p.setViewportSize({width:1140,height:780})
  await p.mouse.move(20,15)
  await p.keyboard.press('m')
  await p.waitForFunction(()=>[...document.querySelectorAll('#grid button')].every(b=>b.getBoundingClientRect().top>=innerHeight||b.getBoundingClientRect().bottom<0||b.querySelector('canvas')))
  await shot('overview')
} finally {
  await browser.close()
  server.httpServer.close()
}
