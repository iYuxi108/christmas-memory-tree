import assert from 'node:assert/strict'
import {live} from './live.mjs'
import {sampleParticles} from './sampleParticles.mjs'

await live(async page=>{
  const sample=await page.evaluate(()=>{
    const {particles}=app.scene.tree
    return {source:particles.material.vertexShader,
      params:Array.from(particles.geometry.attributes.params.array.subarray(0,3072)),probe:true}
  })
  const frames=await page.evaluate(sampleParticles,sample)
  console.log('GPU feedback',frames)
  for(const [i,f] of frames.entries()){
    assert.equal(f.stepError,0)
    if([0,1,2,4].includes(i)) assert.ok(f.flow>.01 && f.low>.01)
    else assert.ok(f.flow<1e-6 && f.low<1e-6)
  }
  const result=await page.evaluate(()=>{
    const {wish,uniforms,photos,decor,tree}=app.scene
    return [0,1,2,3].map(i=>{
      wish.start();wish.setPattern(i);wish.pose(2.7)
      const during=photos.visibility===0 && decor.crystals.count===0
      wish.finish()
      return during && !wish.active && photos.visibility===1 && decor.crystals.count===10 &&
        tree.star.scale.y===1 && uniforms.remaining.value===0 && uniforms.wishTime.value===0
    })
  })
  assert.deepEqual(result,[true,true,true,true])
  console.log('PASS 30 vs 120 fps, high/low flow in transit, zero at landing and return; 4 poses')
})
