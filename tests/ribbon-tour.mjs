import assert from 'node:assert/strict'
import {live} from './live.mjs'
import {openFilm,pose,restored,cancel,encode,frame} from './film-fixture.mjs'
import {ribbonCue,fireworks} from '../src/export/RibbonTour.js'
for(const n of [3,6]){
  const plan=Array.from({length:n},()=>({camera:{angle:.4}}))
  const counts=Array(n).fill(0)
  let last
  for(let i=0;i<900;i++){
    const cue=ribbonCue(i/30,plan,true,false)
    assert.ok(cue.camera.zoom>=1/1.08&&cue.camera.pitch<.41)
    if(last)assert.ok(Math.abs(cue.camera.angle-last.angle)<.014)
    last=cue.camera
    if(i>=120&&i<690)counts[cue.index]++
    if(i>=840)assert.equal(cue.writing,1)
    assert.deepEqual(ribbonCue(i/30,plan,false,true).camera,ribbonCue(0,plan,false,true).camera)
  }
  assert.ok(counts.every(t=>t>=95))
  console.log('Tour stops (frames)',counts)
  await live(async p=>{
    await openFilm(p,n)
    await p.selectOption('#movieStyle','ribbon')
    const before=await pose(p)
    await cancel(p)
    await restored(p,before)
    for(const tall of [false,true]){
      await encode(p,tall)
      const data=[]
      for(const second of [2,...counts.map((_,i)=>Number((4+(i+.5)*19/n).toFixed(2))),26,28.6]){
        const d=await frame(p,second,'172-'+n+'-'+Number(tall))
        data.push([second,d.top.warm,d.tree.luma,d.print.luma,d.sky.warm])
        assert.ok(d.tree.luma>17&&d.print.luma>17)
      }
      console.log('n, tall, [t,title,tree,print,fireworks]',n,tall,data)
      assert.ok(data.at(-2)[1]>data[0][1]+200)
      assert.ok(data.at(-1)[4]>data.at(-2)[4]+30)
      await restored(p,before)
    }
    await p.emulateMedia({reducedMotion:'reduce'})
    await p.selectOption('#movieTime','28.8');await p.click('#movieSample')
    await p.waitForSelector('#movieStill:visible')
    await restored(p,before)
  })
}
const rays=(low,still)=>{
  let n=0
  const ctx=new Proxy({},{get:(_,k)=>()=>{if(k==='stroke')n++}})
  fireworks(ctx,0,0,.6,still,low)
  return n
}
assert.deepEqual([rays(false,false),rays(true,false),rays(true,true)],[52,24,0])
console.log('PASS pose, reduced motion, budget, pause and abort while paused')
