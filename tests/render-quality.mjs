import assert from 'node:assert/strict'
import {RenderQuality} from '../src/utils/device.js'
import {live} from './live.mjs'
const q=new RenderQuality()
const feed=(n,ms,blocked)=>{for(let i=0;i<n;i++)q.sample(ms,blocked);return q.level}
assert.equal(feed(70,50),1)
assert.equal(feed(50,50),1)
assert.equal(feed(50,50),0)
assert.equal(feed(600,16),1)
for(let i=0;i<500;i++){q.sample(41);q.sample(43)}
assert.equal(q.level,1)
assert.equal(feed(500,50,true),1)
assert.equal(feed(500,16),2)
console.log('PASS 2 -> 1 -> 0 -> 1, hysteresis, pause, recovery -> 2')
await live(async page=>{
  const widths=await page.evaluate(()=>{
    const s=app.scene
    return [2,1,0,2].map(level=>{
      s.adaptive.level=level
      s.resize()
      return [s.renderer.domElement.width,s.bloom.levels[0][0].width]
    })
  })
  console.log(widths)
  for(let i=0;i<2;i++) assert.ok(widths[0][i]>widths[1][i] && widths[1][i]>widths[2][i])
  assert.deepEqual(widths[0],widths[3])
  await page.setViewportSize({width:390,height:844})
  assert.ok(await page.evaluate(()=>{
    const s=app.scene
    s.adaptive.slow=35
    document.dispatchEvent(new Event('visibilitychange'))
    return !s.adaptive.slow && s.adaptive.cooldown>0 && s.last===0
  }))
  await page.waitForFunction(()=>app.scene.camera.aspect<1)
  await page.mouse.move(195,420)
  await page.mouse.wheel(0,220)
  await page.waitForFunction(()=>app.scene.controls.zoom>1 && app.scene.camera.aspect<1)
})
