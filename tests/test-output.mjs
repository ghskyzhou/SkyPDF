import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'

export async function checkOutput(page,bytes,name) {
  const downloading=page.waitForEvent('download')
  await page.keyboard.press('Control+s')
  const download=await downloading
  assert.equal(download.suggestedFilename(),name)
  assert.ok((await readFile(await download.path())).equals(bytes))
  // Intercept only the final print call, without opening a system dialog.
  await page.evaluate(()=>{
    window.printedPDF=null
    document.addEventListener('load',function intercept(e){
      const frame=e.target
      if(!(frame instanceof HTMLIFrameElement)) return
      document.removeEventListener('load',intercept,true)
      frame.contentWindow.print=()=>{
        window.printedPDF=frame.src
        frame.contentWindow.dispatchEvent(new Event('afterprint'))
      }
    },true)
  })
  await page.keyboard.press('Control+p')
  await page.waitForFunction(()=>window.printedPDF)
  const digest=await page.evaluate(async()=>{
    const pdf=await fetch(window.printedPDF)
    if(pdf.headers.get('content-type')!=='application/pdf') throw Error('Expected PDF')
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await pdf.arrayBuffer())))
  })
  assert.ok(Buffer.from(digest).equals(createHash('sha256').update(bytes).digest()))
  await page.waitForSelector('iframe',{state:'detached'})
  console.log('Download and print source verified',name)
}
