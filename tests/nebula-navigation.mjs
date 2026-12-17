import assert from 'node:assert/strict'
import {live,demo} from './live.mjs'

const out='.test-output/upgrade/nebula-navigation-'
const state=(p,s)=>p.waitForFunction(s=>app.scene.nebula.state===s,s)
const get=p=>p.evaluate(()=>{
  const s=app.scene.nebula,n=s.navigation
  return {yaw:n.yaw,pitch:n.pitch,auto:n.autoYaw,clock:n.autoClock,drag:n.dragging,lens:n.lens,
    tree:app.scene.controls.bookmark(),
    gl:!app.scene.renderer.getContext().isContextLost(),draw:s.target}
})
async function edgePixels(p,stamp){
  const bytes=await p.screenshot({path:out+stamp+'.png'})
  return p.evaluate(async uri=>{
    const a=await createImageBitmap(await (await fetch(uri)).blob())
    const c=document.createElement('canvas');c.width=a.width;c.height=a.height
    const ctx=c.getContext('2d');ctx.drawImage(a,0,0);a.close()
    const {data}=ctx.getImageData(0,0,c.width,c.height),edges=[0,0,0,0],quarters=[0,0,0,0]
    let glare=0
    for(let y=0;y<c.height-100;y++)for(let x=0;x<c.width;x++){
      const i=(y*c.width+x)*4,l=data[i]+data[i+1]+data[i+2]
      if(l>620)glare++
      if(l<178)continue
      quarters[(x>=c.width/2?1:0)+(y>=c.height/2?2:0)]++
      if(x<c.width*.14)edges[0]++
      if(x>c.width*.86)edges[1]++
      if(y<c.height*.14)edges[2]++
      if(y>c.height*.74)edges[3]++
    }
    return {edges,quarters,glare}
  },'data:image/png;base64,'+bytes.toString('base64'))
}
for(const [width,height,touch,n] of [[1716,878,false,3],[390,844,true,9],[390,844,true,0]])await live(async p=>{
  const button=id=>touch?p.tap('#'+id):p.click('#'+id)
  if(n){
    await p.setInputFiles('#files',Array.from({length:n},(_,i)=>demo(i)))
    await p.waitForFunction(n=>app.uploader.photos.length===n&&!app.uploader.busy,n)
  }else{
    await button('library');await button('examples')
    await p.waitForFunction(()=>!app.uploader.showDemo)
  }
  await p.evaluate(()=>{const s=app.scene;s.adaptive.level=2;s.adaptive.pause(45000);s.resize()})
  const base=await get(p).catch(()=>p.evaluate(()=>({tree:app.scene.controls.bookmark()})))
  for(const id of ['library','studioOpen','nebulaOpen'])await button(id)
  await state(p,'nebula')
  if(n)await p.waitForFunction(()=>app.scene.nebula.memories.idle.visible)
  const before=await get(p)
  await p.waitForTimeout(2400)
  const idle=await get(p)
  assert.ok(idle.auto-before.auto>.071&&idle.auto-before.auto<.21)
  const initial=await edgePixels(p,'idle-'+n)
  const cdp=touch?await p.context().newCDPSession(p):null
  async function pointer(type,x,y){
    if(touch)await cdp.send('Input.dispatchTouchEvent',{type:{down:'touchStart',move:'touchMove',up:'touchEnd'}[type],touchPoints:type==='up'?[]:[{x,y,id:0}]})
    else if(type==='down'){await p.mouse.move(x,y);await p.mouse.down()}
    else if(type==='up')await p.mouse.up()
    else await p.mouse.move(x,y)
  }
  async function drag(a,b,long=false){
    await pointer('down',a[0],a[1])
    await p.waitForFunction(()=>app.scene.nebula.navigation.dragging)
    const down=await get(p)
    for(let i=1;i<=13;i++){
      await pointer('move',a[0]+(b[0]-a[0])*i/13,a[1]+(b[1]-a[1])*i/13)
      if(long&&i===7)await p.waitForTimeout(170)
    }
    const x=await get(p)
    await pointer('up',b[0],b[1])
    return {...x,down}
  }
  const a=[.91*width,.57*height],b=[.08*width,.57*height]
  const held=await drag(a,b,true)
  assert.ok(held.drag&&Math.abs(held.auto-held.down.auto)<1e-6)
  assert.ok(Math.abs(held.yaw-idle.yaw)>4.40,'wide drag crosses >250 degrees')
  const released=await get(p)
  await p.waitForTimeout(375)
  const coast=await get(p)
  assert.ok(Math.abs(coast.yaw-released.yaw)>.12,'inertia visible after release')
  await drag(a,b);await drag(a,b)
  assert.ok(Math.abs((await get(p)).yaw)>Math.PI*4,'at least two accumulated revolutions')
  const rotated=await edgePixels(p,'post-drag-'+n)
  await drag([.24*width,.23*height],[.24*width,.86*height])
  const pole=await get(p)
  assert.ok(pole.pitch>.79&&pole.pitch<=1.051&&pole.gl)
  const tilted=await edgePixels(p,'tilted-'+n)
  for(const shot of [initial,rotated,tilted]){
    assert.ok(shot.edges.every(n=>n>8)&&shot.quarters.every(n=>n>22),'still star points on every edge and quadrant')
    assert.ok(shot.glare<width*height*.003,'avoid white overload')
  }
  // Verify steady automatic movement resumes after interaction, then freezes under
  // a live OS reduced-motion change rather than jumping back to the start angle.
  await p.waitForTimeout(2350)
  const resumed=await get(p)
  await p.waitForTimeout(1000)
  const turning=await get(p)
  assert.ok(turning.auto-resumed.auto>.028)
  if(n){
    await button('nebulaPick');await p.waitForSelector('#viewer[open]')
    const s=await get(p)
    await p.waitForTimeout(420)
    assert.equal((await get(p)).auto,s.auto)
    await button('exit');await state(p,'nebula')
  }
  await p.emulateMedia({reducedMotion:'reduce'})
  await p.waitForFunction(()=>app.scene.wish.reduced.matches)
  const frozen=await get(p)
  await p.waitForTimeout(780)
  const heldStill=await get(p)
  assert.equal(heldStill.auto,frozen.auto)
  assert.equal(heldStill.clock,frozen.clock)
  const still=await drag(a,b)
  await p.waitForTimeout(280)
  assert.ok(Math.abs(still.yaw-heldStill.yaw)>4.40)
  assert.equal((await get(p)).yaw,still.yaw)
  assert.deepEqual((await get(p)).tree.target,base.tree.target)
  await button('nebulaExit');await state(p,'tree')
  assert.ok(await p.evaluate(()=>app.scene.photos.visible&&app.scene.tree.visible&&!app.scene.nebula.cloud.visible))
  console.log({viewport:[width,height],n,
    swipe:Math.abs(held.yaw-idle.yaw)*180/Math.PI,
    inertia:Math.abs(coast.yaw-released.yaw)*180/Math.PI,
    turn:Math.abs(pole.yaw)*180/Math.PI,pitch:pole.pitch*180/Math.PI,
    auto:(idle.auto-before.auto)*180/Math.PI,edges:[initial.edges,rotated.edges,tilted.edges]})
  console.log('PASS initial, long swipe, multiple revolutions and pole, star coverage, inertial glide, auto hold/resume, reveal and reduced-motion freeze')
},{viewport:{width,height},hasTouch:touch,isMobile:touch})
