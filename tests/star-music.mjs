import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {readFile,mkdir,writeFile,truncate,unlink} from 'node:fs/promises'
import {randomUUID} from 'node:crypto'
import {ChristmasTree} from '../src/scene/ChristmasTree.js'
import {disposeTree} from '../src/utils/helpers.js'
import {Vector3,PerspectiveCamera} from 'three'

const url=process.env.TEST_URL || 'http://localhost:5173/'
const tree=new ChristmasTree({time:{value:0},height:{value:768}},{particles:400,modest:true})
const camera=new PerspectiveCamera(31,16/9,.1,180)
const starVertices=tree.star.children[0].geometry.attributes.position.count
const normal=new Vector3()
const facing=[]
for(const yaw of [0,Math.PI/2,Math.PI,3*Math.PI/2,2*Math.PI]){
  camera.position.set(Math.sin(yaw)*20,8.02,Math.cos(yaw)*20)
  camera.lookAt(tree.star.position)
  camera.updateMatrixWorld()
  tree.update(yaw,yaw)
  tree.updateMatrixWorld()
  assert.equal(tree.star.rotation.y,tree.foliage.rotation.y)
  assert.deepEqual(tree.star.position.toArray(),[0,8.02,0])
  normal.set(0,0,1).transformDirection(tree.star.matrixWorld).transformDirection(camera.matrixWorldInverse)
  facing.push(Math.round(normal.z*100)/100)
  assert.ok(Math.abs(normal.z-Math.cos(yaw))<.04)
}
disposeTree(tree)
console.log('PASS crown and tree aligned, view-space normal',facing)

await mkdir('.test-output',{recursive:true})
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'})
const errors=[]
const bytes=await readFile('public/assets/music/winter.wav')
// Use a shorter playable copy so duration distinguishes custom audio from the bundled song.
const sample=Buffer.from(bytes.subarray(0,96044))
sample.writeUInt32LE(sample.length-8,4)
sample.writeUInt32LE(sample.length-44,40)
const song={name:'冬夜 01.wav',mimeType:'audio/wav',buffer:sample}
const oversized='.test-output/oversized-'+randomUUID()+'.wav'

async function open(mobile=false,noStorage=false){
  const p=await browser.newPage(mobile?{viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2}:{viewport:{width:1366,height:768}})
  p.setDefaultTimeout(8000)
  // Check the actual star draw in the served bundle, including the view transform.
  await p.addInitScript(count=>{
    const proto=WebGL2RenderingContext.prototype
    const locate=proto.getUniformLocation,send=proto.uniformMatrix4fv,draw=proto.drawArrays
    const matrices=new WeakSet()
    let facing
    proto.getUniformLocation=function(program,name){
      const key=locate.call(this,program,name)
      if(key && name==='modelViewMatrix') matrices.add(key)
      return key
    }
    proto.uniformMatrix4fv=function(...args){
      if(matrices.has(args[0])) facing=args[2][10]
      return send.apply(this,args)
    }
    proto.drawArrays=function(...args){
      if(args[0]===this.TRIANGLES && args[2]===count) window.starFacing=facing
      return draw.apply(this,args)
    }
  },starVertices)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errors.push(m.text())})
  p.on('request',r=>{
    const u=new URL(r.url())
    if(!['blob:','data:'].includes(u.protocol)&&(u.origin!==new URL(url).origin||r.method()!=='GET'))errors.push(r.url())
  })
  if(noStorage) await p.addInitScript(()=>Object.defineProperty(window,'indexedDB',{value:null}))
  await p.goto(url,{waitUntil:'networkidle'})
  await p.waitForSelector('#music:enabled')
  if(await p.isVisible('#skipIntro')) await p.click('#skipIntro')
  return p
}
async function pick(p,file,tap=false){
  const [chooser]=await Promise.all([p.waitForEvent('filechooser'),tap?p.tap('#pickTrack'):p.click('#pickTrack')])
  await chooser.setFiles(file)
  await p.waitForSelector('#tracks',{state:'hidden'})
  assert.equal(await p.textContent('#trackName'),file.name)
}
const playing=p=>p.waitForFunction(()=>{
  const a=document.querySelector('#audio')
  return a.src.startsWith('blob:')&&!a.paused&&a.currentTime>0&&a.loop&&Math.abs(a.duration-2)<.1
})
try{
  const p=await open()
  const shot=async (key,expected=1)=>{
    await p.waitForTimeout(850)
    const actual=await p.evaluate(()=>window.starFacing)
    console.log(key,actual)
    assert.ok(Math.abs(actual-expected)<.08,'Rendered crown '+key)
    await p.screenshot({path:'.test-output/star-'+key+'.png',clip:{x:565,y:0,width:236,height:194}})
  }
  await shot('front')
  for(const key of ['side','back']){
    await p.mouse.move(200,358)
    await p.mouse.down()
    await p.mouse.move(502,358,{steps:7})
    await p.mouse.up()
    await shot(key,key==='side'?0:-1)
  }
  await p.click('#reset')
  await shot('reset')
  await p.click('#changeTrack')
  assert.ok(await p.isDisabled('#restoreTrack'))
  await pick(p,song)
  assert.ok(await p.$eval('#audio',a=>a.paused))
  await p.click('#music')
  await playing(p)
  await p.fill('#volume','29')
  await p.click('#music')
  assert.ok(await p.$eval('#audio',a=>a.paused&&a.volume===.29))
  await p.click('#music')
  await playing(p)
  const prev=await p.$eval('#audio',a=>a.src)
  await p.click('#changeTrack')
  // Give Chrome a real path instead of serializing 30 MiB over the automation pipe.
  await writeFile(oversized,sample,{flag:'wx'})
  await truncate(oversized,30*1024*1024+1)
  for(const [file,expected] of [
    [{...song,name:'bad.txt'},'请选择'],
    [{...song,buffer:Buffer.from('bad audio')},'损坏'],
    [oversized,'30 MiB']
  ]){
    const start=performance.now()
    await p.setInputFiles('#trackFile',file)
    await p.waitForFunction(s=>document.querySelector('#trackHint').textContent.includes(s),expected)
    console.log('PASS rejected',expected,Math.round(performance.now()-start),'ms')
    assert.equal(await p.$eval('#audio',a=>a.src),prev)
  }
  const next={...song,name:'snow.wav'}
  await pick(p,next)
  await playing(p)
  assert.notEqual(await p.$eval('#audio',a=>a.src),prev)
  await p.setInputFiles('#files','src/images/greeting.webp')
  await p.waitForFunction(()=>document.querySelector('#count').textContent==='1')
  await p.click('#library')
  await p.click('#clear')
  await p.click('#confirmDelete')
  await p.waitForFunction(()=>document.querySelector('#count').textContent==='0')
  await p.reload({waitUntil:'networkidle'})
  await p.waitForSelector('#music:enabled')
  assert.equal(await p.textContent('#trackName'),next.name)
  assert.ok(await p.$eval('#audio',a=>a.paused))
  await p.click('#music')
  await playing(p)
  await p.setInputFiles('#files','src/images/greeting.webp')
  await p.waitForFunction(()=>document.querySelector('#count').textContent==='1')
  await p.click('#changeTrack')
  await p.click('#restoreTrack')
  await p.waitForFunction(()=>document.querySelector('#audio').currentTime>0&&document.querySelector('#audio').src.endsWith('/winter.wav'))
  await p.reload({waitUntil:'networkidle'})
  await p.waitForSelector('#music:enabled')
  assert.ok(await p.isDisabled('#restoreTrack'))
  assert.equal(await p.textContent('#count'),'1')
  console.log('PASS selection, play, pause, volume, validation, replacement, persistence, restore and album independence')
  await p.close()
  const m=await open(true)
  const session=await m.context().newCDPSession(m)
  for(const [type,x] of [['touchStart',80],['touchMove',233],['touchEnd',null]]){
    await session.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y:390}]:[]})
  }
  await m.waitForFunction(()=>Math.abs(window.starFacing)<.08)
  await m.tap('#reset')
  await m.waitForFunction(()=>window.starFacing>.99)
  console.log('PASS touch rotation and reset of rendered crown')
  for(const [width,height] of [[390,844],[320,470],[280,510],[650,246],[844,390]]){
    await m.setViewportSize({width,height})
    await m.waitForTimeout(260)
    assert.ok(await m.evaluate(()=>document.querySelector('.greeting').getBoundingClientRect().right<=document.querySelector('#tools').getBoundingClientRect().left))
    await m.tap('#changeTrack')
    await m.waitForTimeout(330)
    await m.screenshot({path:'.test-output/music-'+width+'.jpg',quality:95,scale:'css'})
    assert.ok(await m.evaluate(()=>[...document.querySelectorAll('#tracks button')].every(el=>{
      const r=el.getBoundingClientRect()
      return r.top>=0&&r.bottom<=innerHeight&&el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
    })))
    await m.tap('#tracks .close')
  }
  await m.tap('#changeTrack')
  await pick(m,song,true)
  await m.tap('#music')
  await playing(m)
  await m.close()
  const temp=await open(false,true)
  await temp.click('#changeTrack')
  await pick(temp,song)
  await temp.click('#music')
  await playing(temp)
  await temp.reload({waitUntil:'networkidle'})
  await temp.waitForSelector('#music:enabled')
  assert.ok(await temp.isDisabled('#restoreTrack'))
  console.log('PASS touch selection, five layouts, no-storage fallback')
  assert.deepEqual(errors,[])
}finally{
  console.log({errors})
  await browser.close()
  await unlink(oversized).catch(error=>{if(error.code!=='ENOENT') throw error})
}
