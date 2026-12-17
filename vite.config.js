import { defineConfig } from 'vite'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'

// Only hash reviewed public files and bundled resources. Never enumerate private files.
function offline(){
  return {
    name:'offline-tree',
    apply:'build',
    writeBundle({dir},bundle){
      const names=['star.svg','pwa/tree.webmanifest','pwa/icon-192.png','pwa/icon-512.png',
        ...Object.keys(bundle).filter(f=>f==='index.html'||/^assets\/.+\.(css|js|webp)$/.test(f))].sort()
      const template=readFileSync('src/offline-worker.js','utf8')
      const hash=createHash('sha256').update(template)
      const integrity=Object.fromEntries(names.map(name=>{
        const bytes=readFileSync(join(dir,name))
        hash.update(name).update(bytes)
        return [name,'sha256-'+createHash('sha256').update(bytes).digest('base64')]
      }))
      const notices=[
        ['vendor/three/LICENSE','three-LICENSE.txt'],
        ['node_modules/mediabunny/LICENSE','mediabunny-LICENSE.txt']
      ]
      for(const [source,output] of notices)writeFileSync(join(dir,output),readFileSync(source))
      const mediabunny=JSON.parse(readFileSync('node_modules/mediabunny/package.json','utf8'))
      writeFileSync(join(dir,'third-party-notices.txt'),[
        'Three.js (MIT): three-LICENSE.txt — source: https://github.com/mrdoob/three.js',
        'Mediabunny (MPL-2.0): mediabunny-LICENSE.txt — exact corresponding source (src/ in tarball):',
        'https://registry.npmjs.org/mediabunny/-/mediabunny-'+mediabunny.version+'.tgz',''
      ].join('\n'))
      writeFileSync(join(dir,'sw.js'),template
        .replace('__REVISION__',hash.digest('hex').slice(0,16))
        .replace('__SHELL__',JSON.stringify(names))
        .replace('__INTEGRITY__',JSON.stringify(integrity)))
    }
  }
}

export default defineConfig({
  base: './',
  plugins: [offline()],
  worker: {format:'es'},
  optimizeDeps:{include:['mediabunny']},
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    watch: { ignored: ['**/*.zip', '**/.cache/**', '**/.test-output/**'] },
  },
  preview: { host: '0.0.0.0', port: 4173, strictPort: true },
  build: {
    // Keep the local Three distribution in its own cacheable chunk.
    chunkSizeWarningLimit: 800,
    rollupOptions: { output: { manualChunks: { three: ['three'] } } },
  },
})
