import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {createHash} from 'node:crypto'
import {readFile,readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {chromium} from 'playwright-core'
import {demo} from './live.mjs'

const prefix='/christmas-memory-tree/'
const worker=await readFile('src/offline-worker.js','utf8')
async function snapshot(dir){
  const map=new Map()
  async function walk(path=''){
    for(const entry of await readdir(join(dir,path),{withFileTypes:true})){
      const name=path+entry.name
      if(entry.isDirectory())await walk(name+'/')
      else map.set(name,await readFile(join(dir,name)))
    }
  }
  await walk()
  return map
}
const dist=await snapshot('dist')
const html=String(dist.get('index.html'))
const shell=JSON.parse(String(dist.get('sw.js')).split('const shell=new Set(')[1].split('.map(')[0])
const label=(page,name)=>page.replace('<html lang="zh-CN"','<html lang="zh-CN" data-release-fixture="'+name+'"')
const asBuffer=(b)=>Buffer.from(b)
const sha=(data,format='hex')=>createHash('sha256').update(data).digest(format)
function release(name){
  const app=new Map(dist)
  const js='assets/release-'+sha('js-'+name).slice(0,8)+'.js'
  const style='assets/release-'+sha('css-'+name).slice(0,8)+'.css'
  // Keep Vite's whole import graph exact. Its lazy chunks may import the
  // original entry JS and preload original CSS by hashed filename.
  app.set(js,asBuffer(';window.__testRelease='+JSON.stringify(name)+';'))
  app.set(style,asBuffer(':root{--test-release:'+name+'}'))
  const marked=html.replace('</head>','  <link rel="stylesheet" href="./'+style+'">\n</head>')
    .replace('</body>','  <script type="module" src="./'+js+'"></script>\n</body>')
  app.set('index.html',asBuffer(label(marked,name)))
  const files=[...shell,js,style]
  const hash=Object.fromEntries(files.map(p=>[p,'sha256-'+sha(app.get(p),'base64')]))
  const version=sha(name).slice(0,16)
  app.set('sw.js',asBuffer(worker.replace('__REVISION__',version).replace('__SHELL__',JSON.stringify(files)).replace('__INTEGRITY__',JSON.stringify(hash))))
  return {app,version}
}
const a=release('alpha'),b=release('beta')
// The lab may opt into the exact previous local build. In a fresh checkout,
// emulate the prior release's observable cache-first/lifecycle protocol.
let legacy
try{legacy=await snapshot(process.env.LEGACY_DIST||'.test-output/pwa-legacy-2ec380b')}
catch(error){
  if(error.code!=='ENOENT')throw error
  legacy=new Map(dist)
  legacy.set('sw.js',asBuffer(`
    const scope=self.registration.scope, cacheName='tree:'+scope+':legacy-fixture'
    const shell=new Set(${JSON.stringify(shell)}.map(p=>new URL(p,scope).href))
    self.addEventListener('install',e=>e.waitUntil(caches.open(cacheName).then(c=>c.addAll([...shell]))))
    self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
    self.addEventListener('fetch',e=>{
      const u=new URL(e.request.url);u.search='';u.hash=''
      const key=u.href===scope?new URL('index.html',scope).href:u.href
      if(e.request.method==='GET'&&shell.has(key))
        e.respondWith(caches.match(key,{cacheName}).then(r=>r||fetch(e.request)))
    })
  `))
}
legacy.set('index.html',asBuffer(label(String(legacy.get('index.html')),'legacy')))
const apps={legacy,alpha:a.app,beta:b.app}
const mime={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',
  webp:'image/webp',svg:'image/svg+xml',png:'image/png',webmanifest:'application/manifest+json',wav:'audio/wav'}
const flags={html:'legacy',worker:'legacy',bad:'',landing:0,lag:false}
const history=[]
const server=createServer((req,res)=>{
  const route=new URL(req.url,'http://localhost')
  if(!route.pathname.startsWith(prefix))return res.writeHead(404).end('outside scope')
  const filename=decodeURIComponent(route.pathname.slice(prefix.length))||'index.html'
  const isPage=filename==='index.html'
  history.push({filename,query:route.search,cache:req.headers['cache-control'],version:flags.html})
  if(isPage&&flags.landing)return res.writeHead(flags.landing,{'cache-control':'no-store'}).end('fixture HTTP '+flags.landing)
  const version=filename==='sw.js'?flags.worker:flags.html
  const body=apps[version].get(filename)
  if(!body)return res.writeHead(404).end('not found')
  res.setHeader('cache-control','public, max-age=86400')
  res.setHeader('content-type',mime[filename.split('.').at(-1)]||'application/octet-stream')
  if(filename===flags.bad)return res.end(Buffer.concat([body,asBuffer('\n<!-- bad snapshot byte -->')]))
  if(isPage&&flags.lag){
    // Send headers and part of the HTML so the timeout proves it covers
    // the body as well as offline before headers.
    res.flushHeaders()
    res.write(body.subarray(0,64))
    const t=setTimeout(()=>res.end(body.subarray(64)),7200)
    res.on('close',()=>clearTimeout(t))
    return
  }
  res.end(body)
})
await new Promise((resolve,reject)=>{
  server.on('error',reject)
  server.listen(0,'127.0.0.1',resolve)
})
const url='http://127.0.0.1:'+server.address().port+prefix
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'})
const ready=p=>p.waitForSelector('nav [data-add]:enabled')
const workerReady=p=>p.waitForFunction(()=>!!navigator.serviceWorker.controller)
const fixture=p=>p.locator('html').getAttribute('data-release-fixture')
const waiting=p=>p.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration())?.waiting)
const kick=p=>p.evaluate(async()=>{await (await navigator.serviceWorker.getRegistration()).update()})
const count=p=>p.waitForFunction(()=>document.querySelector('#count').textContent==='1')
const cachesFor=p=>p.evaluate(()=>caches.keys())
async function assertRelease(p,name){
  await p.waitForFunction(name=>document.documentElement.dataset.releaseFixture===name,name)
  try{await ready(p)}catch(error){
    const problem=await p.locator('#problem').textContent()
    throw Error('Release '+name+' did not start: '+problem,{cause:error})
  }
  assert.equal(await fixture(p),name)
  if(name!=='legacy'){
    assert.deepEqual(await p.evaluate(()=>[window.__testRelease,
      getComputedStyle(document.documentElement).getPropertyValue('--test-release').trim()]),[name,name])
  }
  assert.equal(await p.locator('#installApp').count(),0)
}
function setFlags(extra={}){
  Object.assign(flags,{html:'legacy',worker:'legacy',bad:'',landing:0,lag:false},extra)
}
try{
  for(const touch of [false,true]){
    setFlags()
    const ctx=await browser.newContext({viewport:touch?{width:390,height:844}:{width:1366,height:768},
      isMobile:touch,hasTouch:touch,reducedMotion:'reduce'})
    try{
      const p=await ctx.newPage(),problems=[]
      p.on('pageerror',e=>problems.push(e.message))
      const click=id=>p.locator('#'+id)[touch?'tap':'click']()
      await p.goto(url)
      await workerReady(p);await assertRelease(p,'legacy')
      await p.setInputFiles('#files',[demo(1)]);await count(p)
      await click('library')
      await p.locator('.dateLabel').first()[touch?'tap':'click']()
      await p.fill('#dateValue','2024-12-24');await click('dateSave')
      await p.waitForSelector('#dateEditor',{state:'hidden'})
      await click('studioOpen');await click('wishes')
      await p.fill('#wishText','仍保留本地设置')
      await click('wishSave')
      await p.waitForSelector('#wishEditor',{state:'hidden'})
      const other=await ctx.newPage()
      await other.goto(url);await workerReady(other);await assertRelease(other,'legacy')

      setFlags({html:'alpha',worker:'alpha'})
      assert.equal((await p.goto(url+'?normal-refresh=1')).fromServiceWorker(),true)
      await assertRelease(p,'legacy')
      await kick(p);await waiting(p)
      await p.waitForSelector('#updateApp[hidden]',{state:'detached'})
      await click('library');await click('studioOpen')
      // Call the same installed handler through the actual document button.
      // A zooming mobile modal can move between touch-down and touch-up.
      const update=()=>p.locator('#updateApp').evaluate(button=>button.click())
      await update()
      await p.waitForFunction(()=>document.querySelector('#toast').textContent.includes('关闭其他圣诞树页面'))
      await assertRelease(other,'legacy')
      await other.close()
      await update();await assertRelease(p,'alpha');await count(p)
      assert.ok((await cachesFor(p)).some(x=>x.endsWith(a.version)))
      console.log('PASS prior cache-first version still needs its Update step; another tab blocks it, no forced reload, albums intact',touch)
      await p.evaluate(()=>localStorage.setItem('navigation-fixture','kept'))

      // Latest website now serves beta but the controller must stay alpha.
      // Header and render evidence ensure we didn't just hit the HTTP cache.
      setFlags({html:'beta',worker:'alpha'})
      const live=await p.goto(url)
      assert.equal(live.status(),200);await assertRelease(p,'beta');await count(p)
      assert.ok((await cachesFor(p)).every(x=>!x.endsWith(b.version)))
      assert.ok(history.some(x=>x.filename==='index.html'&&x.version==='beta'&&x.cache?.includes('no-cache')))
      await p.goto(url+'index.html?verify=online')
      await assertRelease(p,'beta')
      assert.ok(history.some(x=>x.query==='?verify=online'))
      await ctx.setOffline(true)
      await p.goto(url)
      await assertRelease(p,'alpha');await count(p)
      await ctx.setOffline(false)
      console.log('PASS network-first alpha serves actual beta HTML and matching JS/CSS on the original URL; offline uses whole alpha',touch)

      setFlags({html:'beta',worker:'alpha',landing:503})
      assert.equal((await p.goto(url)).status(),200)
      await assertRelease(p,'alpha');await count(p)
      for(const code of [404,403]){
        flags.landing=code
        const negative=await p.goto(url)
        assert.equal(negative.status(),code)
        assert.match(await p.locator('body').textContent(),new RegExp(String(code)))
      }
      setFlags({html:'beta',worker:'alpha'})
      assert.equal((await p.goto(url+'unrelated-path.html')).status(),404)
      assert.equal((await p.goto(new URL('/unrelated.html',url).href)).status(),404)
      setFlags({html:'beta',worker:'alpha',lag:true})
      const start=Date.now()
      await p.goto(url);await assertRelease(p,'alpha')
      const seconds=+((Date.now()-start)/1000).toFixed(2)
      assert.ok(seconds>=2.9&&seconds<6.7,'timeout '+seconds)
      console.log('PASS online 503 and stalled body fall back; 404 and 403 correctly not hidden; seconds',touch,seconds)

      // A CDN serving a mismatched HTML snapshot may never replace alpha.
      setFlags({html:'beta',worker:'beta',bad:'index.html'})
      const rejected=await p.evaluate(async()=>{
        const r=await navigator.serviceWorker.getRegistration()
        return new Promise(async resolve=>{
          const timer=setTimeout(()=>resolve('timed-out'),9000)
          const watch=()=>{
            const w=r.installing
            const check=()=>{
              if(w?.state==='redundant'||w?.state==='installed'){clearTimeout(timer);resolve(w.state)}
            }
            w?.addEventListener('statechange',check)
            check()
          }
          r.addEventListener('updatefound',watch)
          watch()
          try{await r.update()}catch{}
        })
      })
      assert.equal(rejected,'redundant','mismatched install must fail')
      assert.equal(await p.evaluate(async()=>!!(await navigator.serviceWorker.getRegistration())?.waiting),false)
      assert.equal(await p.evaluate(async term=>{
        const k=(await caches.keys()).find(x=>x.endsWith(term))
        return k?!!await caches.match(location.origin+'/christmas-memory-tree/index.html',{cacheName:k}):false
      },b.version),false)
      setFlags({html:'beta',worker:'beta'})
      await kick(p);await waiting(p)
      // Pretend a still newer worker is caching content concurrently.
      const future='tree:'+url+':after-beta-fixture'
      await p.evaluate(name=>caches.open(name).then(()=>{}),future)
      await click('library');await click('studioOpen')
      await p.waitForSelector('#updateApp:visible')
      await update();await assertRelease(p,'beta');await count(p)
      const saved=await cachesFor(p)
      assert.ok(saved.some(x=>x.endsWith(a.version))&&saved.some(x=>x.endsWith(b.version))&&saved.includes(future))
      // One edge node still serves alpha's document but origin has only beta
      // assets. Retained alpha hashed JS/CSS must load, not get mixed with beta.
      const stale=apps.alpha.get('index.html')
      const proper=apps.beta.get('index.html')
      apps.beta.set('index.html',stale)
      try{
        assert.ok(!apps.beta.has('assets/index-'+sha('js-alpha').slice(0,8)+'.js'))
        await p.goto(url);await assertRelease(p,'alpha')
      }finally{apps.beta.set('index.html',proper)}
      await p.goto(url);await assertRelease(p,'beta')
      await ctx.setOffline(true)
      await p.goto(url);await assertRelease(p,'beta');await count(p)
      assert.equal(await p.evaluate(()=>localStorage.getItem('navigation-fixture')),'kept')
      await click('library')
      assert.equal(await p.locator('.dateLabel').first().textContent(),'2024-12-24')
      await click('studioOpen');await click('wishes')
      assert.equal(await p.inputValue('#wishText'),'仍保留本地设置')
      assert.deepEqual(problems,[])
      console.log('PASS integrity rejects mismatched shell, beta subsequently installs; alpha/next caches safe, offline photos/date/wish unchanged',touch)
    }finally{await ctx.close()}
  }
}finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
