// Run against the Vite dev server. Measure actual pixels in isolated production
// layers, so snow, group rotation and exposure cannot create false positives.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const url=process.env.TEST_URL || 'http://localhost:5173/'
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome',
  args:['--enable-unsafe-swiftshader']})
const errors=[]
try{
  for(const mobile of [false,true]){
    const page=await browser.newPage({
      viewport:mobile ? {width:390,height:844} : {width:960,height:540},
      hasTouch:mobile, isMobile:mobile,
    })
    page.on('console',msg=>{if(msg.type()==='error') errors.push(msg.text())})
    page.on('pageerror',err=>errors.push(err.message))
    // Exercise both shader branches even on a low-core test runner.
    await page.addInitScript(()=>{
      Object.defineProperty(navigator,'hardwareConcurrency',{value:8})
      Object.defineProperty(navigator,'deviceMemory',{value:8})
    })
    // Use a separate canvas, with no real album and no second animation loop.
    await page.route(url,route=>route.fulfill({contentType:'text/html',body:
      '<meta name="viewport" content="width=device-width"><canvas style="width:100vw;height:100vh"></canvas><footer><nav></nav></footer>'}))
    await page.goto(url)
    const result=await page.evaluate(async()=>{
      const {SceneManager}=await import('/src/scene/SceneManager.js')
      const app=new SceneManager(document.querySelector('canvas'),()=>{},msg=>{if(msg) throw Error(msg)})
      cancelAnimationFrame(app.frame)
      const {tree,scene,camera,renderer,sky,controls,uniforms}=app
      try{
        await new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>reject(Error('Sky texture did not load')),10000)
          function check(){
            if(!sky.map.value.image) return requestAnimationFrame(check)
            clearTimeout(timer)
            resolve()
          }
          check()
        })
        controls.update(camera,1)
        const gl=renderer.getContext()
        const width=gl.drawingBufferWidth,height=gl.drawingBufferHeight
        const skyMesh=scene.children.find(o=>o.material?.uniforms===sky)
        const flare=scene.children.find(o=>o.isMesh && o.position.y===tree.star.position.y)
        const lights=tree.ribbon.children.find(o=>o.isPoints)
        function pixels(obj,time){
          uniforms.time.value=time
          renderer.render(obj,camera)
          const data=new Uint8Array(width*height*4)
          gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,data)
          return data
        }
        function changed(obj,t0,t1){
          const a=pixels(obj,t0), b=pixels(obj,t1)
          const counts=[0,0]
          for(let i=0;i<a.length;i+=4){
            if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>3)
              counts[Number(i>=a.length/2)]++
          }
          return counts
        }
        const skyDelta=changed(skyMesh,0,4)
        const haloDelta=changed(flare,1.19,3.57)
        // Follow one bright point through a complete wrap, with no parent motion.
        const index=lights.geometry.attributes.orbit.count-45
        lights.geometry.setDrawRange(index,1)
        const start=lights.geometry.attributes.orbit.getX(index)
        const seed=lights.geometry.attributes.params.getY(index)
        const wrap=(1-start)/(.016+.009*(seed%1))
        function peak(t){
          const a=pixels(lights,t)
          let k=0
          for(let i=0;i<a.length;i+=4) if(a[i]>a[k]) k=i
          return [k/4%width,Math.floor(k/4/width),a[k]]
        }
        const path=[0,2,wrap-.001,wrap+.001,wrap+1.5].map(peak)
        lights.geometry.setDrawRange(0,Infinity)
        const memory=()=>({...renderer.info.memory,programs:renderer.info.programs.length})
        const draw=t=>{
          uniforms.time.value=t
          tree.update(t)
          app.bloom.render(scene,camera)
        }
        draw(0)
        const before=memory()
        for(let i=1;i<=120;i++) draw(i/2)
        const after=memory()
        const initialWidth=gl.drawingBufferWidth
        app.quality=.79
        app.resize()
        draw(61)
        return {modest:app.profile.modest,skyDelta,haloDelta,path,before,after,
          initialWidth,reducedWidth:gl.drawingBufferWidth,error:gl.getError()}
      }finally{ app.dispose() }
    })
    console.log(result)
    assert.equal(result.modest,mobile)
    assert.equal(result.skyDelta[0],0)
    assert.ok(result.skyDelta[1]>1000 && result.haloDelta[1]>100)
    const [a,b,c,d,e]=result.path
    assert.ok(a[2]>0 && b[2]>0 && Math.hypot(a[0]-b[0],a[1]-b[1])>5)
    assert.ok(c[2]===0 && d[2]===0 && e[2]>0)
    assert.deepEqual(result.before,result.after)
    assert.ok(result.reducedWidth<result.initialWidth)
    assert.equal(result.error,0)
    await page.close()
  }
  assert.deepEqual(errors,[])
  console.log('PASS sky motion and ground mask, halo, ribbon movement and seam, resources and resize')
}finally{
  if(errors.length) console.error(errors)
  await browser.close()
}
