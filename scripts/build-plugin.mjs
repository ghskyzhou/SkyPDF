import {cpSync,readFileSync,writeFileSync} from 'node:fs'
import {build} from 'vite'
import {createCanvas,loadImage} from '@napi-rs/canvas'

await build({mode:'extension',build:{outDir:'plugin'}})
cpSync('extension','plugin',{recursive:true})
const logo=await loadImage(readFileSync('src/assets/logo.svg'))
for(const side of [16,48,128]) {
  const canvas=createCanvas(side,side)
  canvas.getContext('2d').drawImage(logo,0,0,side,side)
  writeFileSync('plugin/'+side+'.png',canvas.toBuffer('image/png'))
}
