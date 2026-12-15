import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdir} from 'node:fs/promises'

const url=process.env.TEST_URL || 'http://localhost:5173/'
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome',
  args:['--enable-unsafe-swiftshader']})
await mkdir('.test-output',{recursive:true})
const errors=[]
async function open({mobile=false,reduced=false,stall=false}={}){
  const p=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1366,height:768},
    hasTouch:mobile,isMobile:mobile,reducedMotion:reduced?'reduce':'no-preference'})
  p.setDefaultTimeout(18000)
  p.on('console',m=>{if(m.type()==='error'||m.type()==='warning') errors.push(m.text())})
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',r=>{
    const u=new URL(r.url())
    if(!['blob:','data:'].includes(u.protocol) && (u.origin!==new URL(url).origin || r.method()!=='GET'))
      errors.push(r.url())
  })
  await p.addInitScript(()=>{
    // Observe the values actually submitted to the GPU, without exporting app internals.
    window.introStats={uploads:0,first:null,left:null,started:0,finished:0,runs:0}
    const s=window.introStats
    const proto=WebGL2RenderingContext.prototype
    const locate=proto.getUniformLocation,send=proto.uniform1f,submit=proto.texSubImage2D
    const locations=new WeakSet()
    proto.getUniformLocation=function(program,name){
      const key=locate.call(this,program,name)
      if(key && name==='remaining') locations.add(key)
      return key
    }
    proto.uniform1f=function(location,value){
      if(locations.has(location)){
        if(!s.left && value>0) s.runs++
        if(s.first===null){s.first=value;s.started=performance.now()}
        s.left=value
        if(!value && !s.finished) s.finished=performance.now()
      }
      return send.call(this,location,value)
    }
    proto.texSubImage2D=function(...args){
      const src=args.at(-1)
      if(src?.width===448 && src.height===584) s.uploads++
      return submit.apply(this,args)
    }
  })
  if(stall){
    let release
    const gate=new Promise(resolve=>{release=resolve})
    p.release=release
    await p.route(/\/01(-[\w-]+)?\.webp$/,async route=>{await gate;await route.continue()})
  }
  await p.goto(url,{waitUntil:'domcontentloaded'})
  await p.waitForFunction(()=>window.introStats.first!==null)
  return p
}
const remaining=(p,seconds)=>p.waitForFunction(s=>window.introStats.left!==null && window.introStats.left<=s,seconds)
const shot=(p,name)=>p.screenshot({path:'.test-output/intro-test-'+name+'.jpg',quality:92})
async function complete(p){
  await remaining(p,0)
  await p.waitForFunction(()=>document.querySelector('#skipIntro').hidden &&
    !document.querySelector('.greeting canvas') &&
    ['.greeting img','.greeting p'].every(selector=>{
      const style=getComputedStyle(document.querySelector(selector))
      return style.opacity==='1' && style.visibility==='visible'
    }))
  assert.equal(await p.isVisible('#problem'),false)
  return p.evaluate(()=>window.introStats)
}
async function penPixels(p){
  return p.evaluate(()=>{
    const c=document.querySelector('.greeting canvas')
    const copy=c.cloneNode(false).getContext('2d',{willReadFrequently:true})
    copy.drawImage(c,0,0)
    const pixels=copy.getImageData(0,0,c.width,c.height).data
    let ink=0
    for(let i=3;i<pixels.length;i+=4) if(pixels[i]>60) ink++
    return ink
  })
}
try{
  const p=await open()
  assert.ok(await p.evaluate(()=>window.introStats.first>7.3))
  await p.click('#music')
  await p.waitForFunction(()=>document.querySelector('audio').currentTime>0)
  await remaining(p,2.3)
  const a=await penPixels(p)
  await remaining(p,1.1)
  const b=await penPixels(p)
  assert.ok(a>0 && b>a)
  const done=await complete(p)
  console.log('Wall time from first to last GPU uniform update (ms)',done.finished-done.started)
  assert.ok(done.finished-done.started>=7000 && done.finished-done.started<8000)
  assert.equal(done.uploads,9)
  assert.ok(await p.$eval('#audio',audio=>!audio.paused))
  console.log('PASS natural, pen coverage, uninterrupted music',done,a,b)
  await p.mouse.click(676,332)
  await p.waitForSelector('#viewer[open]')
  await p.keyboard.press('Escape')
  await p.waitForSelector('#viewer',{state:'hidden'})
  // A tab upgraded from the previous version may still carry its completion flag.
  await p.evaluate(()=>sessionStorage.setItem('christmas-tree:intro:v1','done'))
  await p.reload({waitUntil:'domcontentloaded'})
  await p.waitForSelector('#skipIntro')
  await remaining(p,6.2)
  assert.ok(await p.evaluate(()=>window.introStats.left>0))
  await shot(p,'reload')
  const replay=await complete(p)
  assert.ok(replay.first>7.3 && replay.runs===1 && replay.uploads===9)
  assert.ok(replay.finished-replay.started>=7000 && replay.finished-replay.started<8000)
  console.log('PASS one full replay on same-tab reload with legacy flag',replay)
  const session=await p.context().newCDPSession(p)
  await session.send('Network.enable')
  await session.send('Network.setCacheDisabled',{cacheDisabled:true})
  await p.reload({waitUntil:'networkidle'})
  await p.click('#skipIntro')
  assert.equal((await complete(p)).runs,1)
  await p.reload({waitUntil:'networkidle'})
  await p.keyboard.press('Escape')
  assert.equal((await complete(p)).runs,1)
  console.log('PASS cache-disabled reload, skip, reload again and Escape')
  await p.close()

  for(const left of [7.35,3.7,.48]){
    const m=await open({mobile:true})
    await remaining(m,left)
    if(left===3.7){
      await shot(m,'portrait')
      await m.evaluate(()=>{
        Object.defineProperty(document,'hidden',{value:true,configurable:true})
        document.dispatchEvent(new Event('visibilitychange'))
      })
      const before=await m.evaluate(()=>window.introStats.left)
      await m.waitForTimeout(550)
      assert.equal(await m.evaluate(()=>window.introStats.left),before)
      await m.setViewportSize({width:844,height:390})
      await m.evaluate(()=>{
        delete document.hidden
        document.dispatchEvent(new Event('visibilitychange'))
      })
      await remaining(m,before-.3)
      await shot(m,'landscape')
      console.log('PASS visibility pause and resume, rotate',before)
    }
    const actual=await m.evaluate(()=>window.introStats.left)
    assert.ok(actual>0)
    await m.tap('#skipIntro')
    await complete(m)
    await m.waitForFunction(()=>window.introStats.uploads===9)
    if(left===3.7) await m.setViewportSize({width:390,height:844})
    await m.waitForTimeout(450)
    await m.touchscreen.tap(192,409)
    await m.waitForSelector('#viewer[open]')
    console.log('PASS tap skip and select photo, seconds left',actual)
    await m.close()
  }

  const reduced=await open({reduced:true})
  assert.equal((await complete(reduced)).first,0)
  await reduced.reload({waitUntil:'networkidle'})
  assert.equal((await complete(reduced)).runs,0)
  await reduced.close()
  const empty=await open()
  await empty.keyboard.press('Escape')
  await complete(empty)
  await empty.click('#library')
  await empty.click('#examples')
  await empty.waitForSelector('#album',{state:'hidden'})
  await empty.reload({waitUntil:'networkidle'})
  const result=await complete(empty)
  assert.ok(result.first>7.3 && result.uploads===0)
  console.log('PASS reduced motion, Escape, empty album',result)
  await empty.close()

  const slow=await open({stall:true})
  await slow.waitForFunction(()=>window.introStats.uploads===8)
  assert.ok(await slow.evaluate(()=>window.introStats.left>0))
  const end=await complete(slow)
  assert.equal(end.uploads,8)
  slow.release()
  await slow.waitForFunction(()=>window.introStats.uploads===9)
  console.log('PASS no wait for stalled photo and late arrival',end)
  await slow.close()
  assert.deepEqual(errors,[])
  console.log('PASS console, runtime and local requests')
}finally{
  console.log({errors})
  await browser.close()
}
