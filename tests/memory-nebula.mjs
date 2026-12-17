import assert from 'node:assert/strict'
import {live,demo} from './live.mjs'

const state=(p,s)=>p.waitForFunction(s=>app.scene.nebula.state===s,s)
async function open(p,btn){
  for(const id of ['library','studioOpen','nebulaOpen'])await btn(id)
  await state(p,'nebula')
}
async function measure(p){
  return p.evaluate(async()=>{
    const scene=app.scene
    scene.benchmark='high';scene.renderer.info.autoReset=false
    const dt=[],calls=[],points=[]
    let last=performance.now()
    for(let i=0;i<65;i++){
      const now=await new Promise(requestAnimationFrame)
      if(i>4){
        dt.push(now-last)
        calls.push(scene.renderer.info.render.calls)
        points.push(scene.renderer.info.render.points)
      }
      last=now
    }
    dt.sort((a,b)=>a-b)
    return {p50:dt[30],p95:dt[56],calls:Math.max(...calls),points:Math.max(...points),level:scene.adaptive.level}
  })
}
const upload=async(p,n)=>{
  const start=await p.evaluate(()=>app.uploader.photos.length)
  await p.setInputFiles('#files',Array.from({length:n},(_,i)=>demo(i)))
  await p.waitForFunction(n=>!app.uploader.busy&&app.scene.photos.children.length===n,start+n)
}
const card=p=>p.evaluate(()=>{
  const s=app.scene
  return s.photos.origin(s.photos.children[0],s.camera,s.renderer.domElement)
})
const close=async (p,btn)=>{
  await p.waitForSelector('#viewer[open]')
  await state(p,'focus')
  await btn('exit')
  await state(p,'nebula')
}
await live(async p=>{
  const click=id=>p.click('#'+id)
  await click('library');await click('examples')
  await open(p,click)
  await click('nebulaPick')
  await p.waitForFunction(()=>document.querySelector('#toast').textContent.includes('还没有照片'))
  assert.match(await p.textContent('#toast'),/还没有照片/)
  assert.equal(await p.isVisible('#viewer'),false)
  await click('nebulaExit');await state(p,'tree')
  await upload(p,1)
  await open(p,click)
  await click('nebulaPick');await close(p,click)
  await click('nebulaExit');await state(p,'tree')
  await upload(p,8)
  const before=await measure(p)
  await open(p,click)
  const after=await measure(p)
  console.log('Same Chrome 1366x768 9 photos, tree vs nebula',before,after)
  assert.equal(before.level,after.level)
  assert.ok(after.calls<=before.calls+3&&after.points<=before.points)
  assert.ok(after.p95<=Math.max(32,before.p95*1.45),'nebula exceeded frame budget')
  const origin=await card(p)
  await p.mouse.click(origin.x,origin.y)
  assert.equal(await p.isVisible('#viewer'),false)
  assert.ok(await p.evaluate(()=>!app.scene.photos.visible))
  let previous
  for(let i=0;i<3;i++){
    await p.evaluate(()=>{for(let j=0;j<6;j++)nebulaPick.click()})
    await p.waitForSelector('#viewer[open]')
    const id=await p.evaluate(()=>app.viewer.item.id)
    assert.notEqual(id,previous)
    previous=id
    await close(p,click)
  }
  await p.keyboard.press('Escape')
  await state(p,'tree')
  await p.emulateMedia({reducedMotion:'reduce'})
  const key=async id=>{await p.focus('#'+id);await p.keyboard.press('Enter')}
  const original=await p.evaluate(()=>app.scene.photos.children.map(m=>m.uuid))
  for(let round=0;round<10;round++){
    await open(p,key)
    await key('nebulaPick')
    await close(p,key)
    await key('nebulaExit')
    await state(p,'tree')
    assert.deepEqual(await p.evaluate(()=>app.scene.photos.children.map(m=>m.uuid)),original)
    assert.ok(await p.evaluate(()=>app.scene.photos.children.every(m=>m.position.x===m.userData.x&&m.position.z===m.userData.z)&&!app.scene.uniforms.nebula.value.x))
  }
  console.log('PASS 0 / 1 / 9, no idle pick, spam, no repeats, keyboard 10 cycles, original meshes and anchor coordinates')
})
await live(async p=>{
  const tap=id=>p.tap('#'+id)
  await upload(p,18)
  await p.evaluate(()=>{app.scene.adaptive.level=0;app.scene.resize()})
  await open(p,tap)
  assert.deepEqual(await p.evaluate(()=>[app.scene.nebula.cloud.children.length,app.scene.nebula.cloud.stars.geometry.drawRange.count,
    app.scene.nebula.cloud.stars.material.uniforms.time.value]),[2,10600,0])
  const pt=await card(p)
  await p.touchscreen.tap(pt.x,pt.y)
  assert.equal(await p.isVisible('#viewer'),false)
  await tap('nebulaPick');await close(p,tap)
  await tap('nebulaExit');await state(p,'tree')
  assert.equal(await p.evaluate(()=>app.scene.photos.children.length),18)
  console.log('PASS mobile emulation 18, low, touch pick and restore')
},{viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'})

await live(async p=>{
  const click=id=>p.click('#'+id)
  const read=()=>p.evaluate(()=>app.viewer.item.id)
  await p.setInputFiles('#files',Array.from({length:28},(_,i)=>demo(i)))
  await p.waitForFunction(()=>!app.uploader.busy&&app.uploader.photos.length===28)
  await open(p,click)
  await p.waitForFunction(()=>app.scene.nebula.memories.ids.length===24)
  const unmounted=await p.evaluate(()=>app.uploader.photos.find(row=>!app.scene.nebula.memories.ids.includes(row.id)&&!app.scene.photos.children.some(c=>c.userData.item.id===row.id)))
  await p.evaluate(id=>{
    window.savedRandom=Math.random
    const i=app.uploader.photos.findIndex(p=>p.id===id)
    Math.random=()=>((i+.27)/28)
  },unmounted.id)
  await click('nebulaPick');await p.waitForSelector('#viewer[open]')
  assert.equal(await read(),unmounted.id)
  await close(p,click)
  await p.evaluate(()=>{
    const s=app.storage,original=s.original.bind(s)
    window.bad=app.uploader.photos[0].id
    s.original=id=>id===window.bad?Promise.resolve(new Blob(['this is not an image'],{type:'image/png'})):original(id)
    Math.random=()=>0
  })
  await click('nebulaPick');await p.waitForSelector('#viewer[open]')
  assert.notEqual(await read(),await p.evaluate(()=>window.bad))
  await close(p,click)
  await p.evaluate(async()=>{
    Math.random=window.savedRandom
    const s=app.storage,orig=s.original.bind(s)
    s.original=async id=>{await new Promise(r=>setTimeout(r,450));return orig(id)}
    nebulaPick.click();nebulaExit.click()
  })
  await state(p,'tree')
  assert.equal(await p.isVisible('#viewer'),false)
  assert.ok(await p.evaluate(()=>!app.scene.nebula.selection&&!app.scene.nebula.memories.draw.visible))
  console.log('PASS uniformly eligible current album rows beyond preview cap, unreadable original fallback, cancel pending without stale viewer')
})
