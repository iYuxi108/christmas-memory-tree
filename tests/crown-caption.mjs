import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {live} from './live.mjs'

const dir='.test-output/upgrade'
await mkdir(dir,{recursive:true})
const long='愿每一个飘雪的冬夜都能相逢，愿来年欢喜安康星常在'
const short='愿每一颗星都照亮你'
await live(async p=>{
  // Sample the real stage and 2D layer at deterministic positions in the same
  // clock. The standard custom-wish and visual suites cover wall-clock timing.
  await p.evaluate(()=>{
    const scene=app.scene
    window.restoreUpdate=scene.wish.update
    scene.wish.update=function(){if(this.active)this.pose(this.still?2.7:window.clock)}
  })
  const capture=async(label,t)=>{
    const data=await p.evaluate(async t=>{
      window.clock=t
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
      const s=app.scene,w=s.wish
      const canvas=document.querySelector('#wishGlow'),caption=document.querySelector('#wishCaption')
      const text=caption.getBoundingClientRect(),header=document.querySelector('.greeting').getBoundingClientRect()
      const tools=document.querySelector('#tools').getBoundingClientRect()
      const spot=s.tree.star.position.clone().applyMatrix4(s.camera.matrixWorldInverse)
      const top=(1-spot.clone().setY(spot.y+.68).applyMatrix4(s.camera.projectionMatrix).y)*innerHeight/2
      const ctx=canvas.getContext('2d')
      const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data
      let lit=0,hash=0
      for(let i=3;i<pixels.length;i+=4){
        if(pixels[i]>20)lit++
        hash=(Math.imul(hash,31)+pixels[i])>>>0
      }
      return {lit,hash,particles:w.caption.layout.art.particles,lines:w.caption.layout.art.lines.length,
        first:w.caption.layout.art.lines[0],starScale:s.tree.star.scale.x,dissolve:s.uniforms.dissolve.value,
        size:w.caption.layout.art.size,content:caption.textContent,visible:!canvas.hidden,
        top:text.top,bottom:text.bottom,starTop:top,left:text.left,right:text.right,
        overlapsHeader:text.left<header.right&&text.top<header.bottom,
        overlapsTools:text.right>tools.left&&text.top<tools.bottom,
        transparent:getComputedStyle(canvas).pointerEvents==='none',hiddenForAT:canvas.getAttribute('aria-hidden'),
        live:caption.getAttribute('aria-live'),opacity:+canvas.style.opacity}
    },t)
    if(label)await p.screenshot({path:dir+'/16-'+label+'.jpg',quality:92})
    return data
  }
  for(const [name,width,height,value,low,still,zoom] of [
    ['desktop',1366,768,short,false,false,1],
    ['wide',1920,1080,long,false,false,1],
    ['phone',390,844,long,false,false,1],
    ['narrow',280,510,long,true,false,1/1.08],
    ['landscape',844,390,'Merry Christmas, 老大 ✨',true,false,1/1.08],
    ['still',390,844,short,true,true,1],
    ['close',1024,768,long,false,false,1/1.08]
  ]){
    await p.setViewportSize({width,height})
    await p.emulateMedia({reducedMotion:still?'reduce':'no-preference'})
    const point=await p.evaluate(async({value,low,zoom})=>{
      const s=app.scene
      s.adaptive.level=low?0:2
      s.controls.zoom=s.controls.target.zoom=zoom
      s.resize()
      s.wish.message=value
      window.clock=.02
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
      const star=s.tree.star.position.clone().project(s.camera)
      return [(star.x+1)*innerWidth/2,(1-star.y)*innerHeight/2]
    },{value,low,zoom})
    await p.mouse.click(...point)
    await p.waitForFunction(()=>app.scene.wish.active,null,{timeout:3000})
    const motion1=await capture(!still&&name==='desktop'?'rise':null,1.53)
    const motion2=await capture(!still&&name==='desktop'?'form':null,1.95)
    const hold=await capture(name,2.72)
    const intact=await capture(name==='desktop'?'return':null,4.58)
    const late=await capture(null,5.05)
    if(value===long&&hold.lines===2)assert.ok(hold.first.endsWith('，'))
    assert.ok(hold.visible&&hold.lit>100&&hold.opacity===1)
    assert.equal(hold.content,value)
    assert.equal(hold.hiddenForAT,'true')
    assert.equal(hold.live,'polite')
    assert.equal(hold.transparent,true)
    assert.ok(hold.left>=0&&hold.right<=width&&hold.top>=0&&hold.bottom<hold.starTop,
      name+' '+JSON.stringify(hold))
    assert.ok(!hold.overlapsTools&&!hold.overlapsHeader)
    assert.ok(hold.size>=14&&hold.lines<=2)
    if(!still){
      assert.ok(hold.particles>100&&hold.particles<=(low?650:2400))
      assert.ok(motion1.lit>50&&motion2.lit>50&&motion1.hash!==motion2.hash&&motion2.hash!==hold.hash)
      assert.ok(late.opacity>0&&late.opacity<1)
      assert.ok(intact.bottom<intact.starTop&&intact.starScale===1&&intact.opacity===1&&intact.dissolve===0)
    }else{
      assert.equal(hold.particles,0)
      assert.equal(motion1.hash,hold.hash)
      assert.equal(hold.hash,late.hash)
    }
    if(name==='phone'){
      await p.setViewportSize({width:667,height:375})
      const rotated=await capture('rotated',2.72)
      assert.ok(rotated.bottom<rotated.starTop&&!rotated.overlapsHeader&&!rotated.overlapsTools)
      assert.equal(rotated.content,value)
      console.log('PASS during-wish rotation',rotated.bottom,rotated.starTop.toFixed(2))
    }
    const restored=await p.evaluate(()=>{
      const s=app.scene
      s.wish.finish()
      return [s.camera.zoom,!!s.camera.view?.enabled,document.querySelector('#wishCaption').textContent,
        document.querySelector('#wishGlow').hidden,s.tree.star.scale.x,s.photos.visibility]
    })
    assert.deepEqual(restored,[1,false,'',true,1,1])
    console.log('PASS',name,width,height,'font',hold.size,'lines',hold.lines,'particles',hold.particles,
      'ink samples',motion1.lit,motion2.lit,hold.lit,'bounds',hold.top,hold.bottom,'star top',hold.starTop.toFixed(2))
  }
  // Simulate privacy mode blocking the one-off glyph readback.
  const fallback=await p.evaluate(async()=>{
    const {lettering}=await import('/src/scene/WishLettering.js')
    const api=CanvasRenderingContext2D.prototype,read=api.getImageData
    let art
    try{
      api.getImageData=()=>{throw new DOMException('blocked','SecurityError')}
      art=lettering('圣诞快乐',300,32)
    }finally{api.getImageData=read}
    const c=document.createElement('canvas'),ctx=c.getContext('2d')
    art.draw(ctx,150,75,1)
    return [art.particles,ctx.getImageData(0,0,300,150).data.some(x=>x>0)]
  })
  assert.deepEqual(fallback,[0,true])
  console.log('PASS blocked mask sampling falls back to visible greeting')
  await p.evaluate(()=>{
    const s=app.scene
    s.wish.update=window.restoreUpdate
    delete window.restoreUpdate
    s.wish.message=''
    s.wish.start();s.wish.pose(2.7)
  })
  assert.deepEqual(await p.evaluate(()=>[app.scene.camera.zoom,document.getElementById('wishGlow').hidden]),[1,true])
  await p.click('#reset')
  assert.equal(await p.evaluate(()=>app.scene.wish.active),false)
  console.log('PASS empty message, reset, pointer transparency and accessible text')
})
