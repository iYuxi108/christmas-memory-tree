import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'

const url=process.env.TEST_URL || 'http://localhost:5173/'
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome',
  args:['--enable-unsafe-swiftshader']})
const errors=[]
const sample=/\/0[1-9](?:-[\w-]+)?\.webp$/
async function open(){
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.addInitScript(()=>{
    // Measure actual WebGL uploads of the 448 x 584 prints.
    window.uploads=[]
    const proto=WebGL2RenderingContext.prototype
    const send=proto.texSubImage2D
    proto.texSubImage2D=function(...args){
      const source=args.at(-1)
      const result=send.apply(this,args)
      if(source?.height===584 && source.width===448) window.uploads.push(Math.round(performance.now()))
      return result
    }
  })
  return page
}
async function measure(page,label){
  await page.goto(url,{waitUntil:'commit',timeout:45000})
  await page.waitForFunction(()=>window.uploads?.length>=9,null,{timeout:60000})
  const {times,assets}=await page.evaluate(()=>({
    times:window.uploads,
    assets:performance.getEntriesByType('resource').filter(e=>e.name.endsWith('.webp'))
      .map(e=>[e.name.split('/').pop(),e.encodedBodySize,e.transferSize,Math.round(e.startTime)])
  }))
  const photos=assets.filter(([name])=>/^0[1-9]/.test(name))
  const sum=(arr,key)=>arr.reduce((n,v)=>n+v[key],0)
  console.log(label,{first:times[0],last:times.at(-1),bytes:sum(assets,1),transferred:sum(assets,2),
    firstRequests:photos.slice(0,3).map(a=>[a[0],a[3]])})
  assert.equal(assets.length,11)
  assert.equal(photos.length,9)
  assert.ok(sum(assets,1)<1000000 && sum(photos,1)<400000)
  assert.deepEqual(photos.slice(0,3).map(a=>a[0].slice(0,2)).sort(),['01','03','04'])
}

try{
  const page=await open()
  await measure(page,'cold')
  await measure(page,'warm')
  await page.close()
  if(process.env.TEST_SLOW){
    const slow=await open()
    const client=await slow.context().newCDPSession(slow)
    await client.send('Network.enable')
    await client.send('Network.emulateNetworkConditions',{offline:false,latency:120,
      downloadThroughput:200000,uploadThroughput:90000})
    await measure(slow,'1.6 Mbps')
    await slow.close()
  }
  if(!process.env.MEASURE_ONLY){
    const p=await open()
    let release
    const stalled=new Promise(resolve=>{release=resolve})
    const requests=[]
    await p.route(sample,async route=>{
      const path=new URL(route.request().url()).pathname
      requests.push(path)
      if(path.includes('/01')) await stalled
      if(path.includes('/06')) return route.fulfill({contentType:'image/webp',body:'broken'})
      return route.continue()
    })
    await p.goto(url,{waitUntil:'domcontentloaded'})
    await p.waitForFunction(()=>window.uploads.length===7)
    assert.equal(requests.length,9)
    assert.ok(await p.isEnabled('#music'))
    assert.ok(await p.locator('[data-add]').first().isEnabled())
    await p.setInputFiles('#files','src/images/examples/02.webp')
    await p.waitForFunction(()=>document.querySelector('#count').textContent==='1' && window.uploads.length===8)
    release()
    await p.waitForLoadState('networkidle')
    assert.equal(await p.evaluate(()=>window.uploads.length),8)
    requests.length=0
    await p.reload({waitUntil:'networkidle'})
    await p.waitForFunction(()=>window.uploads.length===1)
    assert.equal(requests.length,0)
    await p.click('#library')
    await p.click('#clear')
    await p.click('#confirmDelete')
    await p.waitForFunction(()=>document.querySelector('#count').textContent==='0')
    await p.reload({waitUntil:'networkidle'})
    assert.equal(requests.length,0)
    console.log('PASS stalled + corrupt cards, uploads, no stale cards, no demo requests on reload')
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}
