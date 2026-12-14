import assert from 'node:assert/strict'

// Hold the response halfway through a real PDF download until the UI is checked.
export function slowPDF(bytes) {
  const split=Math.ceil(bytes.length/2)
  let finish
  return {
    serve(res) {
      res.writeHead(200,{'Content-Type':'application/pdf','Content-Length':bytes.length})
      res.write(bytes.subarray(0,split))
      finish=()=>res.end(bytes.subarray(split))
    },
    async check(page) {
      try {
        await page.waitForSelector('#loadRing[aria-valuenow="50"]')
        assert.equal(await page.textContent('#loadPercent'),'50%')
        assert.equal(await page.isVisible('#drop'),false)
        assert.equal(await page.isVisible('#status'),false)
        assert.equal(await page.isDisabled('#file'),true)
        await page.click('#loadRing')
        await page.keyboard.press('Control+o')
        await page.evaluate(()=>{
          const dataTransfer=new DataTransfer()
          dataTransfer.items.add(new File(['invalid'],'other.pdf'))
          window.dispatchEvent(new DragEvent('drop',{dataTransfer}))
        })
        assert.equal(await page.textContent('#loadPercent'),'50%')
      } finally {finish?.()}
      await page.waitForSelector('#stage .page canvas')
      assert.equal(await page.isVisible('#loading'),false)
      assert.equal(await page.isDisabled('#file'),false)
    }
  }
}
