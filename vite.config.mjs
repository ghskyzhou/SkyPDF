import {defineConfig} from 'vite'
import {cpSync} from 'node:fs'

for (const dir of ['cmaps','standard_fonts','wasm','iccs']) {
  cpSync('node_modules/pdfjs-dist/'+dir, 'public/pdfjs/'+dir, {recursive:true})
}
for (const dep of ['pdfjs-dist','lucide']) {
  cpSync('node_modules/'+dep+'/LICENSE','public/LICENSE-'+dep+'.txt')
}

import {library} from './scripts/library.mjs'

function mount(server) {
  server.middlewares.use(library())
}
export default defineConfig(({mode})=>({
  base:'./',
  plugins:mode==='extension'?[]:[{name:'library',configureServer:mount,configurePreviewServer:mount}],
  server:{host:'127.0.0.1',port:8015,strictPort:true,watch:{ignored:['**/files/**']},fs:{deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/files/**']}},
  preview:{host:'127.0.0.1',port:8015,strictPort:true},
  build:{target:'esnext',rollupOptions:{input:mode==='extension'?'index.html':['index.html','shelf.html','admin.html']}}
}))
