import assert from 'node:assert/strict'
import {live,demo} from './live.mjs'
const out='.test-output/upgrade/art-nebula-'
const state=(p,s)=>p.waitForFunction(s=>app.scene.nebula.state===s,s)
for(const n of [3,1,9]){
  const touch=n===1
  await live(async p=>{
    const btn=id=>touch?p.tap('#'+id):p.click('#'+id)
    await p.setInputFiles('#files',Array.from({length:n},(_,i)=>demo(i+1)))
    await p.waitForFunction(n=>!app.uploader.busy&&app.uploader.photos.length===n&&app.scene.photos.children.length===n,n)
    await p.evaluate(()=>{app.scene.adaptive.level=2;app.scene.adaptive.pause(5000);app.scene.resize()})
    await p.screenshot({path:out+'tree-'+n+'.jpg',quality:88})
    for(const id of ['library','studioOpen','nebulaOpen'])await btn(id)
    await state(p,'nebula')
    await p.waitForFunction(n=>app.scene.nebula.memories.ids.length===n&&app.scene.nebula.memories.idle.visible,n)
    const info=await p.evaluate(()=>{
      const s=app.scene,m=s.nebula.memories
      const depth=m.idle.geometry.attributes.position.array.filter((_,i)=>i%3===2&&i/3<m.count)
      const ink=m.idle.geometry.attributes.ink.array
      const lookup=m.idle.geometry.drawRange.count
      const colors=new Set(Array.from({length:lookup},(_,i)=>Array.from(ink.slice(i*3,i*3+3),v=>Math.round(v*255)).join('/'))).size
      return {clusters:m.clusters,orbs:m.orbs,count:lookup,range:Math.max(...depth)-Math.min(...depth),colors,visible:s.photos.visible,
        hidden:[s.tree,s.decor,s.snow,s.worldDecor.flare,s.worldDecor.floor,s.worldDecor.sparks].every(o=>!o.visible),
        idle:m.idle.visible,gathering:m.draw.visible,light:m.light.visible,rims:m.light.geometry.drawRange.count,points:s.nebula.cloud.stars.geometry.drawRange.count,gl:!!s.renderer.getContext()&&!s.renderer.getContext().isContextLost()}
    })
    console.log(n,info)
    assert.ok(info.hidden&&info.idle&&info.light&&info.rims===info.orbs&&info.gl&&info.points===25500&&!info.gathering&&!info.visible)
    assert.ok(info.range>16&&info.colors>80&&info.clusters>=12&&info.clusters<=18&&info.orbs>=90&&info.count>3100)
    await p.mouse.click(touch?195:858,touch?360:426)
    assert.equal(await p.isVisible('#viewer'),false)
    await p.waitForFunction(()=>!document.querySelector('#toast').textContent)
    await p.screenshot({path:out+'idle-'+n+'.jpg',quality:94})
    if(n===9){
      await p.mouse.move(940,425);await p.mouse.down();await p.mouse.move(623,481,{steps:9});await p.mouse.up()
      await p.waitForFunction(()=>Math.abs(app.scene.nebula.navigation.yaw)>.57)
      await p.screenshot({path:out+'orbit-'+n+'.jpg',quality:94})
      await p.setViewportSize({width:1050,height:720})
      await p.waitForFunction(()=>Math.abs(app.scene.camera.aspect-1050/720)<.01)
    }
    if(!touch&&n===3){
      // Freeze the *actual* animated reveal just before it hands off to the modal
      // so the report shows the individual photo-derived pixels in flight.
      await p.evaluate(()=>{
        const s=app.scene.nebula
        const reveal=s.reveal
        const rng=Math.random
        Math.random=()=>.5
        s.reveal=()=>{window.gathered=()=>{Math.random=rng;reveal.call(s)}}
      })
    }
    await btn('nebulaPick')
    if(!touch&&n===3){
      await p.waitForFunction(()=>window.gathered&&app.scene.nebula.memories.draw.visible)
      await p.screenshot({path:out+'gather-3.jpg',quality:94})
      await p.evaluate(()=>window.gathered())
    }
    await p.waitForSelector('#viewer[open]')
    assert.ok(await p.locator('#fullImage').evaluate(img=>img.naturalWidth>0&&img.naturalHeight>0))
    await p.waitForTimeout(touch?100:460)
    if(n<=3)await p.screenshot({path:out+'reveal-'+n+'.jpg',quality:92})
    const meshIds=await p.evaluate(()=>app.scene.photos.children.map(c=>c.uuid))
    await btn('exit')
    await state(p,'nebula')
    assert.ok(await p.evaluate(()=>!app.scene.nebula.memories.draw.visible&&app.scene.nebula.memories.draw.geometry.drawRange.count===0&&!app.viewer.url))
    await btn('nebulaExit')
    await state(p,'tree')
    assert.deepEqual(await p.evaluate(()=>app.scene.photos.children.map(c=>c.uuid)),meshIds)
    assert.ok(await p.evaluate(()=>{const s=app.scene;return s.tree.visible&&s.decor.visible&&s.photos.visible&&s.snow.visible&&s.worldDecor.flare.visible
      &&!s.nebula.cloud.visible&&!s.nebula.memories.idle.visible&&!s.nebula.memories.light.visible&&!s.nebula.memories.draw.visible
      &&s.nebula.memories.idle.geometry.drawRange.count===0
      &&s.photos.children.every(c=>c.position.x===c.userData.x&&c.position.z===c.userData.z)}))
    console.log('PASS actual sampled RGB depth, idle no rectangles, center reveal only by draw, closed disposes draw and regroup',n)
  },touch?{viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'}:{viewport:{width:1716,height:878}})
}
