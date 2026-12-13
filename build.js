import {build} from 'esbuild'
import {mkdirSync,copyFileSync,readdirSync} from 'node:fs'
mkdirSync('dist',{recursive:true})
for(const f of readdirSync('.'))if(/\.(html|css|js|zip)$/.test(f)&&!['build.js','forma.js'].includes(f))copyFileSync(f,'dist/'+f)
await build({entryPoints:['forma.js'],bundle:true,minify:true,format:'esm',outfile:'dist/studio.js'})
