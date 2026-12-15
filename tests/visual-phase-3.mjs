import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'

const url=process.env.TEST_URL || 'http://localhost:5173/'
await mkdir('.test-output',{recursive:true})
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome',
  args:['--enable-unsafe-swiftshader']})
const errors=[]

// Observe real GPU submissions in both Vite and the built site, without app test hooks.
function observe(){
  const proto=WebGL2RenderingContext.prototype
  const names=new WeakMap()
  const s=window.stats={runs:0,frames:0,live:{}}
  for(const kind of ['Texture','Buffer','Program','VertexArray']){
    const create=proto['create'+kind],remove=proto['delete'+kind],objects=new WeakSet()
    s.live[kind]=0
    proto['create'+kind]=function(...args){
      const o=create.apply(this,args)
      if(o){objects.add(o);s.live[kind]++}
      return o
    }
    proto['delete'+kind]=function(o){
      if(objects.delete(o)) s.live[kind]--
      return remove.call(this,o)
    }
  }
  const locate=proto.getUniformLocation,send=proto.uniform1f,matrix=proto.uniformMatrix4fv
  proto.getUniformLocation=function(program,name){
    const key=locate.call(this,program,name)
    if(key) names.set(key,name)
    return key
  }
  proto.uniformMatrix4fv=function(key,transpose,m){
    if(names.get(key)==='viewMatrix' && m[14]<-5) s.view=Array.from(m)
    return matrix.call(this,key,transpose,m)
  }
  proto.uniform1f=function(key,v){
    const name=names.get(key)
    if(name==='wishTime'){
      if(!s.wishTime && v>0){
        s.runs++
        s.start=performance.now()
        s.frames=0
        s.peak=0
      }
      if(v>0) s.frames++
      if(s.wishTime && !v) s.duration=performance.now()-s.start
    }
    if(['remaining','starGlow','dissolve','wishTime'].includes(name)) s[name]=v
    if(name==='starGlow') s.peak=Math.max(s.peak||0,v)
    return send.call(this,key,v)
  }
}
const stats=p=>p.evaluate(()=>window.stats)
const shot=(p,name)=>p.screenshot({path:'.test-output/star-wish-'+name+'.jpg',quality:95,scale:'css'})
const wait=(p,t)=>p.waitForFunction(t=>window.stats.wishTime>=t,t)
const done=p=>p.waitForFunction(()=>window.stats.wishTime===0 && !window.stats.dissolve && window.stats.starGlow===1)
const settle=p=>p.waitForTimeout(1050)

async function open(mobile){
  const p=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1366,height:768},
    hasTouch:mobile,isMobile:mobile,deviceScaleFactor:mobile?2:1,reducedMotion:'no-preference'})
  p.setDefaultTimeout(12000)
  p.on('console',m=>{if(['warning','error'].includes(m.type())) errors.push(m.text())})
  p.on('pageerror',e=>errors.push(e.message))
  p.on('requestfailed',r=>errors.push([r.url(),r.failure()]))
  p.on('request',r=>{
    const u=new URL(r.url())
    if(!['blob:','data:'].includes(u.protocol)&&(u.origin!==new URL(url).origin||r.method()!=='GET')) errors.push(r.url())
  })
  await p.addInitScript(observe)
  await p.goto(url,{waitUntil:'networkidle'})
  await p.waitForFunction(()=>window.stats.view && window.stats.remaining>0)
  assert.equal(await p.isVisible('#problem'),false)
  await tapStar(p,mobile)
  await p.click('#skipIntro')
  await done(p)
  await settle(p)
  assert.equal((await stats(p)).runs,0)
  return p
}

async function star(p){
  return p.evaluate(()=>{
    const m=window.stats.view,rect=document.querySelector('#stage').getBoundingClientRect()
    const y=8.02*m[5]+m[13], depth=-(8.02*m[6]+m[14])
    return [rect.width/2,rect.height*.5*(1-y/depth/Math.tan(Math.PI*31/360))]
  })
}
async function tapStar(p,mobile=false){
  const point=await star(p)
  if(mobile) await p.touchscreen.tap(...point)
  else await p.mouse.click(...point)
}
async function preview(p,mobile=false){
  if(mobile) await p.touchscreen.tap(192,409)
  else await p.mouse.click(676,332)
  await p.waitForSelector('#viewer[open]')
  const name=await p.getAttribute('#fullImage','alt')
  await p.click('#exit')
  await p.waitForSelector('#viewer',{state:'hidden'})
  return name
}
async function drag(p,x,y,dx,dy=0){
  await p.mouse.move(x,y)
  await p.mouse.down()
  await p.mouse.move(x+dx,y+dy,{steps:7})
  await p.mouse.up()
}

async function desktop(){
  const p=await open(false)
  await p.click('#music')
  await p.waitForFunction(()=>document.querySelector('audio').currentTime>0)
  await p.fill('#volume','27')
  const [x,y]=await star(p)
  await p.mouse.click(x-94,y)
  await p.mouse.move(x,y)
  assert.equal(await p.$eval('#stage',s=>s.style.cursor),'pointer')
  await p.mouse.down()
  await p.waitForTimeout(660)
  await p.mouse.up()
  await drag(p,x,y,30)
  await p.click('#reset')
  await settle(p)
  assert.equal(await preview(p),'示例照片')
  const start=await stats(p)
  assert.equal(start.runs,0)
  console.log('PASS blocked intro, miss, long press, drag and photo')
  await shot(p,'before')
  for(const [i,name] of ['front','side','back'].entries()){
    if(i){
      await drag(p,130,380,302,i===1?130:0)
      if(i===1) await p.mouse.wheel(0,-250)
      await settle(p)
    }
    const {view}=await stats(p)
    assert.ok(Math.abs(view[2]-[0,-.917,0][i])<.04 && (i!==2 || view[10]<-.9))
    await tapStar(p)
    await wait(p,.12)
    if(!i){
      await p.mouse.click(x,y,{clickCount:4})
      await p.mouse.wheel(0,310)
      await drag(p,110,340,201)
      await wait(p,1.18)
      await shot(p,'scatter')
    }
    await wait(p,2.4)
    const pattern=await stats(p)
    assert.ok(pattern.dissolve===1 && pattern.starGlow===0 && pattern.peak>3)
    await shot(p,name)
    await p.mouse.click(676,332)
    assert.ok(!await p.isVisible('dialog[open]'))
    if(!i){await wait(p,4.49); await shot(p,'reform')}
    await done(p)
    const after=await stats(p)
    assert.equal(after.runs,i+1)
    assert.ok(after.duration>5000 && after.duration<5900)
    assert.ok(after.view.every((n,j)=>Math.abs(n-view[j])<.002))
    assert.deepEqual(after.live,start.live)
    assert.ok(await p.$eval('audio',a=>!a.paused && a.volume===.27 && a.currentTime>0))
    console.log('PASS',name,after.duration,after.frames,after.live)
    if(!i){
      await shot(p,'after')
      assert.equal(await preview(p),'示例照片')
    }
  }
  await p.click('#music')
  await p.click('#reset')
  await settle(p)
  await p.click('#library')
  await p.click('#examples')
  await p.waitForSelector('#album',{state:'hidden'})
  await tapStar(p)
  await wait(p,2.6)
  await shot(p,'empty')
  await done(p)
  assert.equal((await stats(p)).runs,4)
  assert.ok(await p.$eval('audio',a=>a.paused))
  assert.equal((await stats(p)).live.Texture,start.live.Texture-9)
  console.log('PASS empty album, paused music')

  await p.setInputFiles('#files',['src/images/examples/03.webp',...Array(18).fill('src/images/examples/02.webp')])
  await p.waitForFunction(()=>document.querySelector('#count').textContent==='19' && !document.querySelector('#clear').disabled)
  await p.click('#library')
  await p.locator('.page').last().click()
  await p.waitForSelector('#album',{state:'hidden'})
  await settle(p)
  assert.equal(await preview(p),'03.webp')
  await tapStar(p)
  await wait(p,2.4)
  await done(p)
  assert.equal(await preview(p),'03.webp')
  await p.click('#library')
  assert.match(await p.locator('.page').last().textContent(),/正在树上/)
  await p.click('#album .close')
  console.log('PASS group 2, same uploaded image before and after')
  await p.emulateMedia({reducedMotion:'reduce'})
  await tapStar(p)
  await wait(p,2.7)
  await p.waitForTimeout(520)
  assert.equal((await stats(p)).wishTime,2.7)
  await done(p)
  await p.emulateMedia({reducedMotion:'no-preference'})
  await tapStar(p)
  await wait(p,.7)
  await p.click('#reset')
  await done(p)
  assert.equal(await preview(p),'03.webp')
  console.log('PASS reduced motion and reset while active')
  await p.close()
}

async function mobile(){
  const p=await open(true)
  const c=await p.context().newCDPSession(p)
  const touch=(type,points)=>c.send('Input.dispatchTouchEvent',{type,
    touchPoints:points.map(([x,y],id)=>({x,y,id}))})
  const [x,y]=await star(p)
  await touch('touchStart',[[x,y],[x+59,y+10]])
  await touch('touchMove',[[x,y],[x+120,y+24]])
  await touch('touchEnd',[])
  await touch('touchStart',[[x,y]])
  await touch('touchMove',[[x+80,y+50]])
  await touch('touchEnd',[])
  await settle(p)
  assert.ok(Math.abs((await stats(p)).view[2])>.4)
  await p.tap('#reset')
  await settle(p)
  assert.equal((await stats(p)).runs,0)
  await tapStar(p,true)
  await wait(p,1.2)
  await p.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true})
    document.dispatchEvent(new Event('visibilitychange'))
  })
  const frozen=(await stats(p)).wishTime
  await p.waitForTimeout(600)
  assert.equal((await stats(p)).wishTime,frozen)
  await p.evaluate(()=>{
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await wait(p,2.39)
  await shot(p,'portrait')
  await p.setViewportSize({width:844,height:390})
  await p.waitForTimeout(220)
  await shot(p,'landscape')
  await done(p)
  await tapStar(p,true)
  await wait(p,2.35)
  await p.setViewportSize({width:280,height:510})
  await p.waitForTimeout(260)
  await shot(p,'narrow')
  await done(p)
  await p.setViewportSize({width:390,height:844})
  await p.waitForTimeout(400)
  assert.equal(await preview(p,true),'示例照片')
  assert.equal((await stats(p)).runs,2)
  console.log('PASS touch, pinch and swipe exclusion, hidden pause at',frozen,'resume, resize, preview')
  await p.close()
}
try{
  console.log('Chrome',browser.version(),url)
  await desktop()
  await mobile()
  assert.deepEqual(errors,[])
  console.log('PASS no warnings, errors, failed or external requests')
}finally{
  console.log({errors})
  await browser.close()
}
