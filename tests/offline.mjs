import {chromium} from 'playwright-core'
import {createServer} from 'node:http'
import assert from 'node:assert/strict'
import {demo} from './live.mjs'

const url=process.env.TEST_URL||'http://localhost:4173/christmas-memory-tree/'
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'})
let revision=1
// A second local origin serves exactly the same build, then a new worker revision.
const proxy=createServer(async(req,res)=>{
  try{
    const upstream=await fetch(new URL(req.url,url))
    const data=Buffer.from(await upstream.arrayBuffer())
    res.setHeader('content-type',upstream.headers.get('content-type')||'text/plain')
    res.writeHead(upstream.status)
    res.end(revision===2&&req.url.endsWith('sw.js')?
      data.toString().replace(/const revision='[^']+'/, "const revision='changed-version'"):data)
  }catch{res.writeHead(500);res.end()}
})
const errors=[]
async function open(address){
  const page=await browser.newPage({reducedMotion:'reduce'})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.goto(address)
  await page.waitForFunction(()=>navigator.serviceWorker.controller&&document.querySelector('nav [data-add]:enabled'))
  assert.equal(await page.isVisible('#problem'),false)
  return page
}
try{
  const page=await open(url)
  const {scope,cached,icons,manifest}=await page.evaluate(async()=>{
    const reg=await navigator.serviceWorker.ready
    const cache=await caches.open((await caches.keys()).find(k=>k.startsWith('tree:')))
    const href=document.querySelector('link[rel=manifest]').href
    const manifest=await fetch(href).then(r=>r.json())
    const icons=[]
    for(const item of manifest.icons){
      const image=new Image();image.src=new URL(item.src,href);await image.decode()
      icons.push(image.naturalWidth)
    }
    return {scope:reg.scope,cached:(await cache.keys()).map(r=>r.url),manifest,icons}
  })
  assert.equal(scope,url)
  assert.equal(manifest.display,'standalone')
  assert.deepEqual(icons,[192,512])
  assert.equal(cached.filter(src=>src.includes('.webp')).length,11)
  assert.ok(cached.every(s=>s.startsWith(url)&&!/(mp4|onnx|wasm|transformers|photo-tags)/.test(s)))
  await page.setInputFiles('#files',[demo(2)])
  await page.waitForFunction(()=>document.querySelector('#count').textContent==='1')
  await page.context().setOffline(true)
  const session=await page.context().newCDPSession(page)
  await session.send('Network.setCacheDisabled',{cacheDisabled:true})
  assert.ok((await page.reload()).fromServiceWorker())
  await page.waitForFunction(()=>document.querySelector('#count').textContent==='1')
  assert.equal(await page.isVisible('#problem'),false)
  assert.ok(await page.locator('#stage').evaluate(c=>c.width>0&&!!c.getContext('webgl2')))
  await page.click('#library')
  await page.click('.tile .preview')
  await page.waitForFunction(()=>document.querySelector('#fullImage').naturalWidth>0)
  console.log('PASS offline hard reload (HTTP cache disabled), WebGL + IDB original, scope, icons, cache entries:',scope,icons,cached.length)
  await page.close()

  await new Promise(resolve=>proxy.listen(0,'127.0.0.1',resolve))
  const p=await open('http://127.0.0.1:'+proxy.address().port+new URL(url).pathname)
  await p.evaluate(()=>caches.open('tree:other-scope:keep').then(()=>{}))
  revision=2
  await p.evaluate(async()=>{await (await navigator.serviceWorker.ready).update()})
  await p.click('#music')
  await p.waitForFunction(()=>!document.querySelector('#audio').paused)
  await p.click('#library')
  await p.click('#studioOpen')
  await p.click('#updateApp',{timeout:13000})
  assert.match(await p.textContent('#toast'),/停止播放/)
  await p.evaluate(()=>document.querySelector('#audio').pause())
  await Promise.all([p.waitForNavigation({timeout:12000}),p.click('#updateApp')])
  await p.waitForSelector('nav [data-add]:enabled')
  const keys=await p.evaluate(()=>caches.keys())
  assert.equal(keys.length,3)
  assert.equal(keys.filter(k=>k.startsWith('tree:'+'http://127.0.0.1:'+proxy.address().port+new URL(url).pathname+':')).length,2)
  assert.ok(keys.includes('tree:other-scope:keep')&&keys.some(k=>k.endsWith('changed-version')))
  assert.deepEqual(errors,[])
  console.log('PASS online version changed, playback guard, manual reload, scoped cleanup, no console errors',keys)
}finally{await browser.close();proxy.close()}
