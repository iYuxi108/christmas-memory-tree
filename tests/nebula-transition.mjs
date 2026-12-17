import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {live,demo,url} from './live.mjs'

const state=(p,value)=>p.waitForFunction(value=>app.scene.nebula.state===value,value)
const sample=(frames,dir,step)=>frames.find(row=>row.dir===dir&&row.step===step)
const out='.test-output/upgrade/'
async function monitor(p,stem){
  await p.evaluate(stem=>{
    const s=app.scene,canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true})
    const steps=[.055,.23,.43,.64,.82,.952,.992],rows=[],times=[[],[]]
    let stamp=0
    const render=s.bloom.render
    window.stopGate=()=>{s.bloom.render=render;return {rows,times}}
    s.bloom.render=function(...args){
      const result=render.apply(this,args),now=performance.now()
      const n=s.nebula
      if(!n?.passing){stamp=0;return result}
      const dir=n.target?0:1
      const t=n.progress
      if(stamp)times[dir].push(now-stamp)
      stamp=now
      if(!stem){
        rows.push({dir,t,stamp:now,travel:s.uniforms.nebulaJourney.value.toArray(),
          glow:s.uniforms.starGlow.value,drift:n.navigation.autoClock})
        return result
      }
      const next=steps.findIndex(step=>!rows.some(r=>r.step===step&&r.dir===dir))
      if(next<0||t<steps[next])return result
      canvas.width=Math.round(Math.min(568, s.renderer.domElement.width))
      canvas.height=Math.round(canvas.width/s.camera.aspect)
      ctx.drawImage(s.renderer.domElement,0,0,canvas.width,canvas.height)
      const d=ctx.getImageData(0,0,canvas.width,canvas.height).data
      let soft=0,strong=0,dust=0
      for(let j=0;j<d.length;j+=4){
        const sum=d[j]+d[j+1]+d[j+2]
        soft+=sum>85
        dust+=sum>170
        strong+=sum>660
      }
      rows.push({dir,step:steps[next],t,stamp:now,
        sky:n.cloud.backdrop.material.uniforms.amount.value,stars:n.cloud.stars.material.uniforms.amount.value,
        foliageStart:s.tree.foliage.children[0].geometry.drawRange.start,
        foliageCount:s.tree.foliage.children[0].geometry.drawRange.count,
        starsInTree:s.tree.visible,deco:s.decor.visible,treeAlpha:s.uniforms.nebula.value.x,
        star:s.tree.star.scale.x,glow:s.uniforms.starGlow.value,photo:s.photos.visible,
        orbs:n.memories.light.visible,orbInk:n.memories.light.material.uniforms.amount.value,
        travel:s.uniforms.nebulaJourney.value.toArray(),drift:n.navigation.autoClock,
        lock:document.querySelector('#nebulaPick').disabled&&document.querySelector('#nebulaExit').disabled,
        soft:soft/(d.length/4),dust:dust/(d.length/4),strong:strong/(d.length/4),
        url:!stem||next===6?null:canvas.toDataURL('image/jpeg',.91)})
      return result
    }
  },stem??'')
  return async()=>{
    const {rows,times}=await p.evaluate(()=>window.stopGate())
    for(const row of rows)if(row.url){
      await writeFile(out+stem+'-'+(row.dir?'back':'out')+'-'+row.step.toFixed(3)+'.jpg',
        Buffer.from(row.url.split(',')[1],'base64'))
      delete row.url
    }
    return {rows,times}
  }
}
function checkPixels(rows){
  // A frame may be dark, but the live WebGL output must never drop to all-dark
  // or show a full-frame burst. These counts aren't a subjective beauty test.
  assert.ok(rows.length>=12)
  for(const {t,soft,dust,strong,lock} of rows){
    assert.ok(soft>.0025&&dust>.00035&&strong<.09&&lock,JSON.stringify({t,soft,dust,strong,lock}))
  }
}
function summary(times){
  return times.map(a=>{
    a=a.filter((x,i)=>x>0&&i>1).sort((x,y)=>x-y)
    return {n:a.length,p95:+(a[Math.floor(.95*a.length)]??0).toFixed(2)}
  })
}
await live(async p=>{
  const click=id=>p.click('#'+id)
  const record=await monitor(p,'transition-desktop')
  await p.setInputFiles('#files',[demo(0),demo(1),demo(2)])
  await p.waitForFunction(()=>app.uploader.photos.length===3&&!app.uploader.busy&&app.scene.photos.children.length===3)
  const base=await p.evaluate(()=>{
    const s=app.scene
    s.controls.cue({angle:.49,pitch:.11,zoom:1.074},true)
    return {cam:s.controls.bookmark(), tree:s.tree.foliage.children[0].geometry.drawRange.count,
      photos:s.photos.children.map(m=>m.uuid)}
  })
  for(const id of ['library','studioOpen','nebulaOpen'])await click(id)
  await state(p,'opening')
  await p.evaluate(()=>{
    for(let i=0;i<7;i++){nebulaPick.click();nebulaExit.click();app.scene.nebula.open()}
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))
  })
  await state(p,'nebula')
  await p.waitForFunction(()=>app.scene.nebula.memories.light.visible)
  assert.equal(await p.isVisible('#viewer'),false)
  const yaw=await p.evaluate(()=>app.scene.nebula.navigation.yaw)
  // Return from a rotated viewpoint rather than resetting the stars first.
  const vp=p.viewportSize(),y=vp.height*.49
  await p.mouse.move(vp.width*.73,y);await p.mouse.down()
  await p.mouse.move(vp.width*.27,y+48,{steps:18});await p.mouse.up()
  await p.waitForFunction(yaw=>Math.abs(app.scene.nebula.navigation.yaw-yaw)>1.0,yaw)
  await click('nebulaExit');await state(p,'return')
  await p.evaluate(()=>{for(let i=0;i<8;i++){nebulaPick.click();nebulaExit.click();app.scene.nebula.open()}})
  await state(p,'tree')
  const {rows,times}=await record()
  checkPixels(rows)
  const b23=sample(rows,1,.23),b43=sample(rows,1,.43),b64=sample(rows,1,.64),b952=sample(rows,1,.952)
  const o23=sample(rows,0,.23),o43=sample(rows,0,.43),o82=sample(rows,0,.82)
  assert.ok(o23.star>0&&o23.foliageStart>0&&o23.travel[1]===1)
  assert.ok(o43.stars>.3&&o82.stars>.95&&o82.orbs)
  assert.ok(b23.orbs&&b23.orbInk>.4&&b23.stars===1&&b23.sky>.8)
  assert.ok(b43.foliageStart===0&&b43.foliageCount>0&&b43.star===0&&b43.travel[1]===-1)
  assert.ok(b64.foliageCount>b43.foliageCount&&b64.star===0)
  assert.ok(b952.star>.9&&b952.glow>1&&b952.glow<1.25)
  assert.ok(rows.filter(r=>r.dir===1).every(r=>r.drift===b23.drift))
  const elapsed=[0,1].map(dir=>sample(rows,dir,.952).stamp-sample(rows,dir,.055).stamp)
  assert.ok(elapsed[0]>1240&&elapsed[0]<2150&&elapsed[1]>1380&&elapsed[1]<2270)
  const final=await p.evaluate(()=>{
    const s=app.scene
    return {cam:s.controls.bookmark(),tree:s.tree.foliage.children[0].geometry.drawRange.count,
      photos:s.photos.children.map(m=>m.uuid),glow:s.uniforms.starGlow.value,
      mesh:s.tree.visible&&s.photos.visible&&s.snow.visible&&s.decor.visible,
      restored:s.tree.star.scale.x===1&&s.uniforms.nebula.value.x===0&&!s.nebula.cloud.visible
        &&!s.nebula.memories.light.visible&&!s.nebula.memories.draw.visible&&s.photos.threads.visible,
      webgl:!s.renderer.getContext().isContextLost(),bar:document.querySelector('#nebulaBar').hidden}
  })
  assert.deepEqual(final.cam.target,base.cam.target)
  for(const key of ['angle','pitch','zoom'])assert.ok(Math.abs(final.cam[key]-base.cam[key])<1e-9)
  assert.deepEqual(final,{...base,cam:final.cam,glow:1,mesh:true,restored:true,webgl:true,bar:true})
  console.log('PASS desktop 3 photos, layered paths, continuous handoff and backdrop, rested camera/trees/photo meshes, fast input guard',
    {elapsed,p95:summary(times),ranges:rows.map(({dir,t,soft,dust,strong,star,orbInk,foliageCount})=>
      ({dir,t,soft,dust,strong,star,orbInk,foliageCount}))})
},{viewport:{width:1716,height:878}})

await live(async p=>{
  const tap=id=>p.tap('#'+id)
  const low=new URL(url);low.searchParams.set('benchmark','low')
  await p.goto(low.href)
  const {ready}=await import('./live.mjs');await ready(p)
  const record=await monitor(p,'transition-mobile')
  await p.setInputFiles('#files',[demo(7)])
  await p.waitForFunction(()=>app.uploader.photos.length===1&&!app.uploader.busy)
  for(const id of ['library','studioOpen','nebulaOpen'])await tap(id)
  await state(p,'opening')
  await p.waitForFunction(()=>app.scene.nebula.progress>.26)
  await p.setViewportSize({width:428,height:880})
  await state(p,'nebula')
  assert.equal(await p.evaluate(()=>app.scene.adaptive.level),0)
  await tap('nebulaExit');await state(p,'return')
  await p.waitForFunction(()=>app.scene.nebula.progress>.3)
  await p.setViewportSize({width:390,height:844})
  await state(p,'tree')
  const {rows,times}=await record()
  checkPixels(rows)
  assert.ok(rows.every(r=>r.travel[2]===.68))
  assert.ok(await p.evaluate(()=>!app.scene.renderer.getContext().isContextLost()&&app.scene.photos.visible))
  console.log('PASS touch 390×844→428×880→390×844, real WebGL at low tier, no black handoff',{p95:summary(times),n:rows.length})
},{viewport:{width:390,height:844},isMobile:true,hasTouch:true})

await live(async p=>{
  const click=id=>p.click('#'+id)
  const open=async()=>{
    for(const id of ['library','studioOpen','nebulaOpen'])await click(id)
    await state(p,'nebula')
  }
  // Separate cold GPU shader compilation from the accessibility timing check.
  // Both visits still drive the same page controls rather than forcing state.
  await open()
  await click('nebulaExit');await state(p,'tree')
  const record=await monitor(p)
  await open()
  await click('nebulaExit');await state(p,'tree')
  const {rows}=await record()
  const elapsed=[0,1].map(dir=>{
    const frames=rows.filter(row=>row.dir===dir)
    assert.ok(frames.length>=3&&frames.at(-1).t>.64,JSON.stringify(frames))
    return frames.at(-1).stamp-frames[0].stamp
  })
  assert.ok(rows.every(r=>r.travel[1]===0&&r.glow<=1&&r.drift===0))
  assert.ok(elapsed.every(ms=>ms>=85&&ms<=430))
  console.log('PASS reduced motion: brief fixed-position blend, no particle travel, independent clock or star accent',elapsed)
},{reducedMotion:'reduce'})
