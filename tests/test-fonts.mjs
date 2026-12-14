import path from 'node:path'
import assert from 'node:assert/strict'
import {cpSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {chromium} from 'playwright-core'

// Compare ink in each line with a Poppler reference, allowing for antialiasing.
async function verifyGlyphs(canvas) {
  const coverage=await canvas.evaluate(async (sheet,reference)=>{
    const img=new Image()
    img.src='data:image/png;base64,'+reference
    await img.decode()
    const c=document.createElement('canvas')
    const w=c.width=img.width,h=c.height=img.height
    const ctx=c.getContext('2d',{willReadFrequently:true})
    ctx.drawImage(img,0,0)
    const expected=ctx.getImageData(0,0,w,h).data
    ctx.drawImage(sheet,0,0,w,h)
    const actual=ctx.getImageData(0,0,w,h).data
    return [[32,77],[87,129],[138,180],[189,255]].map(([start,end])=>{
      let matched=0,total=0
      for(let i=start*w;i<end*w;i++) {
        if(expected[i*4]>150) continue
        total++
        if([0,-1,1,-w,w,-w-1,-w+1,w-1,w+1].some(d=>actual[(i+d)*4]<215)) matched++
      }
      return matched/total
    })
  },readFileSync('tmp/pdfs/reference.png').toString('base64'))
  console.log('Reference ink coverage',coverage)
  assert.ok(coverage.every(v=>v>.93))
}

// Init scripts run in the page only. Reproduce the missing API in the actual
// PDF worker as well, using a test copy so the shipped extension is untouched.
const simulate=!process.env.TEST_CHROME
const extension=simulate?mkdtempSync(path.join(tmpdir(),'skypdf-fonts-')):path.resolve('plugin')
if(simulate) {
  cpSync('plugin',extension,{recursive:true})
  const assets=path.join(extension,'assets')
  const name=readdirSync(assets).find(n=>n.startsWith('pdf.worker.') && n.endsWith('.mjs'))
  const workerFile=path.join(assets,name)
  writeFileSync(workerFile,'delete Math.sumPrecise;\n'+readFileSync(workerFile,'utf8'))
}
const browser=await chromium.launchPersistentContext('',{
  channel:'chromium',headless:true,executablePath:process.env.TEST_CHROME,
  args:['--disable-extensions-except='+extension,'--load-extension='+extension]
})
try {
  browser.setDefaultTimeout(12000)
  const worker=browser.serviceWorkers()[0] || await browser.waitForEvent('serviceworker')
  const page=await browser.newPage()
  if(simulate) await page.addInitScript(()=>{
    delete Math.sumPrecise
  })
  const errors=[]
  page.on('console',m=>{
    if(m.text().includes('TypeError')) errors.push(m.text())
    if(errors.length<3) console.log(m.text().slice(0,180))
  })
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  await page.goto(new URL('/index.html',worker.url()).href)
  console.log(await page.evaluate(()=>navigator.userAgent))
  await page.setInputFiles('#file','tmp/pdfs/test-fonts.pdf')
  const sheet=page.locator('#stage .page[data-loaded=true] canvas')
  await page.waitForSelector('#stage .textLayer span')
  await sheet.screenshot({path:'tmp/pdfs/sheet.png'})
  await verifyGlyphs(sheet)
  await page.locator('#rail').hover()
  await page.locator('#peek canvas').screenshot({path:'tmp/pdfs/preview.png'})
  await verifyGlyphs(page.locator('#peek canvas'))
  await page.mouse.move(100,200)
  await page.keyboard.press('Control+f')
  await page.fill('#query','Definition')
  await page.waitForSelector('.highlight.selected')
  assert.deepEqual(errors,[])
  assert.equal(await page.inputValue('#page'),'1')
} finally {
  await browser.close()
  if(simulate) rmSync(extension,{recursive:true,force:true})
}
