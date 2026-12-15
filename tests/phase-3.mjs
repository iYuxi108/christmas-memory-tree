import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'

const url=process.env.TEST_URL || 'http://localhost:5173/'
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome',
  args:['--enable-unsafe-swiftshader']})
const errors=[],warnings=[]
await mkdir('.test-output',{recursive:true})

async function open(mobile){
  const p=await browser.newPage(mobile ?
    {viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2} :
    {viewport:{width:1366,height:768}})
  p.setDefaultTimeout(12000)
  p.on('console',m=>{
    if(m.type()==='error')errors.push(m.text())
    if(m.type()==='warning')warnings.push(m.text())
  })
  p.on('pageerror',e=>errors.push(e.message))
  p.on('requestfailed',r=>errors.push(r.url()+' '+r.failure()?.errorText))
  p.on('request',r=>{
    const u=new URL(r.url())
    if(!['blob:','data:'].includes(u.protocol) && (r.method()!=='GET'||u.origin!==new URL(url).origin))
      errors.push('Unexpected request '+r.url())
  })
  await p.addInitScript(()=>{
    // Read the view actually submitted to WebGL. Do not assume a touch event moved it.
    const names=new WeakMap(),proto=WebGL2RenderingContext.prototype
    const locate=proto.getUniformLocation,send=proto.uniformMatrix4fv
    window.views=0
    window.presented=0
    const bind=proto.bindFramebuffer,draw=proto.drawElements
    const offscreen=new WeakMap()
    proto.bindFramebuffer=function(target,buffer){
      if(target!==this.READ_FRAMEBUFFER) offscreen.set(this,!!buffer)
      return bind.call(this,target,buffer)
    }
    // The last Bloom pass draws one indexed quad to the default framebuffer.
    proto.drawElements=function(...args){
      if(!offscreen.get(this) && args[1]===6) window.presented++
      return draw.apply(this,args)
    }
    proto.getUniformLocation=function(program,name){
      const key=locate.call(this,program,name)
      if(key) names.set(key,name)
      return key
    }
    proto.uniformMatrix4fv=function(...args){
      const [key,,m]=args
      if(names.get(key)==='viewMatrix' && m[14]<-5){
        window.views++
        window.view=[m[2],m[6],m[10],m[14]]
      }
      return send.apply(this,args)
    }
  })
  await p.goto(url,{waitUntil:'networkidle'})
  await p.waitForSelector('nav [data-add]:enabled')
  await p.waitForSelector('#skipIntro',{state:'hidden',timeout:14000})
  await p.waitForFunction(()=>window.views>0)
  assert.equal(await p.isVisible('#problem'),false)
  return p
}

async function frames(p,label){
  const stats=await p.evaluate(async()=>{
    const gl=document.querySelector('canvas').getContext('webgl2')
    const ext=gl.getExtension('WEBGL_debug_renderer_info')
    const renderer=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown'
    const next=()=>new Promise(resolve=>requestAnimationFrame(resolve))
    const times=[],start=await next(),first=window.presented
    let last=start
    while(last-start<6000){
      const now=await next()
      times.push(now-last)
      last=now
    }
    times.sort((a,b)=>a-b)
    const draws=window.presented-first
    return {renderer,draws,callbacks:times.length,fps:+(1000*draws/(last-start)).toFixed(1),
      p95:+times[Math.floor(.95*times.length)].toFixed(1),max:+times.at(-1).toFixed(1)}
  })
  console.log(label,stats)
  assert.ok(stats.draws>0 && stats.max<1000)
}

async function closed(p){
  await p.waitForSelector('#viewer',{state:'hidden',timeout:1600})
  await p.waitForFunction(()=>!document.querySelector('#fullImage').hasAttribute('src'))
}

async function desktop(){
  const p=await open(false)
  await frames(p,'desktop')
  const paused=await p.evaluate(async()=>{
    // Synthetic visibility flag isolates the application's pause/resume handler.
    const wait=()=>new Promise(r=>setTimeout(r,450))
    const before=window.presented
    Object.defineProperty(document,'hidden',{value:true,configurable:true})
    document.dispatchEvent(new Event('visibilitychange'))
    await wait()
    const hidden=window.presented
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
    await wait()
    return [hidden-before,window.presented-hidden]
  })
  console.log('draws while hidden / resumed',paused)
  assert.ok(paused[0]===0 && paused[1]>0)
  await p.mouse.click(676,332)
  await p.waitForSelector('#viewer[open]')
  await p.waitForTimeout(520)
  const widths=await p.evaluate(async()=>{
    const frame=document.querySelector('#print')
    const w=()=>Math.round(frame.getBoundingClientRect().width)
    const result=[w()]
    document.querySelector('#exit').click()
    const transition=frame.getAnimations()[0]
    if(!transition) throw Error('No closing animation')
    transition.pause()
    for(const time of [140,270]){
      transition.currentTime=time
      result.push(w())
    }
    transition.play()
    return result
  })
  console.log('preview widths at 0/140/270ms',widths)
  assert.ok(widths[0]>widths[1] && widths[1]>widths[2])
  await closed(p)
  await p.mouse.click(676,332)
  await p.waitForSelector('#viewer[open]')
  await p.evaluate(()=>{for(let i=0;i<5;i++)document.querySelector('#exit').click()})
  await closed(p)
  await p.emulateMedia({reducedMotion:'reduce'})
  await p.mouse.click(676,332)
  await p.waitForSelector('#viewer[open]')
  await p.keyboard.press('Escape')
  await closed(p)
  console.log('PASS repeat close, reopen, reduced motion and Escape')
  await p.evaluate(()=>{
    const audio=document.querySelector('audio')
    audio.play=()=>Promise.reject(new DOMException('Blocked','NotAllowedError'))
  })
  await p.click('#music')
  await p.waitForFunction(()=>document.querySelector('#toast').textContent.includes('音乐无法播放'))
  assert.ok(await p.$eval('#audio',a=>a.paused))
  console.log('PASS blocked audio playback feedback')
  await p.close()
}

async function mobile(){
  const p=await open(true)
  async function layout(selectors){
    const problems=await p.evaluate(selectors=>{
      const issues=[]
      if(document.documentElement.scrollWidth>innerWidth)issues.push('horizontal overflow')
      for(const el of document.querySelectorAll(selectors)){
        const r=el.getBoundingClientRect()
        const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)
        const body=el.closest('.body')?.getBoundingClientRect()
        if(!el.contains(hit)||r.left<0||r.top<0||r.right>innerWidth||
          r.bottom>visualViewport.height+.5||(body && (r.top<body.top-.5||r.bottom>body.bottom+.5)))
          issues.push(el.id||el.textContent)
      }
      return issues
    },selectors)
    assert.deepEqual(problems,[])
  }
  for(const [width,height] of [[280,510],[320,568],[360,640],[361,624],[384,774],[650,246],[568,320],[667,375],[740,360],[844,390],[390,844]]){
    await p.setViewportSize({width,height})
    await p.waitForFunction(()=>document.querySelector('canvas').clientHeight===innerHeight)
    await layout('nav button,#tools button')
    await p.tap('#library')
    await p.waitForTimeout(350)
    await layout('#album .close,#album .actions button,#examples')
    if(width===568) await p.screenshot({path:'.test-output/p3-landscape.jpg',quality:92,scale:'css'})
    await p.tap('#album .close')
    console.log('PASS controls and no horizontal overflow',width,height)
  }
  // Keep the layout viewport constant while browser controls shrink the visible area.
  await p.evaluate(()=>{
    Object.defineProperty(visualViewport,'height',{value:650,configurable:true})
    visualViewport.dispatchEvent(new Event('resize'))
  })
  await p.waitForFunction(()=>document.querySelector('canvas').clientHeight===650)
  await layout('nav button,#tools button')
  await p.tap('#library')
  await p.waitForTimeout(350)
  await layout('#album .close,#album .actions button,#examples')
  await p.tap('#album .close')
  await p.evaluate(()=>{
    delete visualViewport.height
    visualViewport.dispatchEvent(new Event('resize'))
  })
  await p.waitForFunction(()=>document.querySelector('canvas').clientHeight===844)
  console.log('PASS visual viewport shrink and restore')
  const session=await p.context().newCDPSession(p)
  const touch=(type,positions)=>session.send('Input.dispatchTouchEvent',{type,
    touchPoints:positions.map(([x,y],id)=>({x,y,id}))})
  const view=async()=>{await p.waitForTimeout(950);return p.evaluate(()=>window.view)}
  const initial=await view()
  await touch('touchStart',[[66,450]])
  await touch('touchMove',[[176,410]])
  await touch('touchEnd',[])
  const rotated=await view()
  assert.ok(Math.abs(rotated[0]-initial[0])>.25)
  await touch('touchStart',[[110,350],[220,400]])
  await touch('touchMove',[[50,300],[270,450]])
  await touch('touchEnd',[])
  const zoomed=await view()
  assert.ok(Math.abs(zoomed[3])<Math.abs(rotated[3])-1)
  await touch('touchStart',[[50,300],[270,450]])
  await touch('touchMove',[[110,350],[220,400]])
  await touch('touchEnd',[])
  const out=await view()
  assert.ok(Math.abs(out[3])>Math.abs(zoomed[3])+1)
  await p.tap('#reset')
  const reset=await view()
  assert.ok(reset.every((v,i)=>Math.abs(v-initial[i])<.12))
  console.log('view matrix samples', [initial,rotated,zoomed,out,reset].map(a=>a.map(v=>+v.toFixed(3))))
  assert.equal(await p.isVisible('dialog[open]'),false)
  const data=await p.evaluate(()=>{
    const c=document.createElement('canvas')
    c.width=480;c.height=800
    const ctx=c.getContext('2d')
    return ['#2266aa','#88aa66','#cc4455'].map(color=>{
      ctx.fillStyle=color;ctx.fillRect(0,0,480,800)
      return c.toDataURL().split(',')[1]
    })
  })
  const ready=n=>p.waitForFunction(n=>document.querySelector('#count').textContent===String(n)
    && !document.querySelector('nav [data-add]').disabled,n)
  await p.tap('#library')
  const [picker]=await Promise.all([p.waitForEvent('filechooser'),p.tap('#album [data-add]')])
  await picker.setFiles(data.map((s,i)=>({name:'sample'+i+'.png',mimeType:'image/png',buffer:Buffer.from(s,'base64')})))
  await ready(3)
  await p.reload({waitUntil:'networkidle'})
  await ready(3)
  await p.tap('#skipIntro')
  await p.waitForSelector('#skipIntro',{state:'hidden'})
  await p.touchscreen.tap(192,409)
  await p.waitForSelector('#viewer[open]')
  await p.waitForFunction(()=>document.querySelector('#fullImage').naturalHeight===800)
  await p.setViewportSize({width:844,height:390})
  await p.waitForTimeout(600)
  await layout('#exit,#print')
  await p.tap('#exit')
  await closed(p)
  await p.tap('#library')
  await p.locator('.preview').first().tap()
  await p.waitForSelector('#viewer[open]')
  await p.touchscreen.tap(9,160)
  await closed(p)
  await p.locator('.remove').first().tap()
  await p.tap('#confirm [data-close]')
  await ready(3)
  await p.locator('.remove').first().tap()
  await p.tap('#confirmDelete')
  await ready(2)
  await p.tap('#clear')
  await p.tap('#confirmDelete')
  await ready(0)
  await p.tap('#album .close')
  console.log('PASS mobile simulated multi-select, reload, tree/album preview, rotate, close, cancel, delete and clear')
  await p.setViewportSize({width:390,height:844})
  await p.tap('#library')
  await p.tap('#examples')
  await p.waitForSelector('#album',{state:'hidden'})
  await frames(p,'mobile emulation')
  await p.close()
}
try{
  console.log('Browser',browser.version(),url)
  await desktop()
  await mobile()
  assert.deepEqual(errors,[])
  console.log('PASS no console errors, page exceptions, failed or external requests')
}finally{
  console.log({errors,warnings})
  await browser.close()
}
