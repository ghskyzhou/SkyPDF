import {defineConfig} from 'vite'
import {cpSync} from 'node:fs'

for (const dir of ['cmaps','standard_fonts','wasm','iccs']) {
  cpSync('node_modules/pdfjs-dist/'+dir, 'public/pdfjs/'+dir, {recursive:true})
}
for (const dep of ['pdfjs-dist','lucide']) {
  cpSync('node_modules/'+dep+'/LICENSE','public/LICENSE-'+dep+'.txt')
}

export default defineConfig({ base:'./', build:{target:'esnext'} })
