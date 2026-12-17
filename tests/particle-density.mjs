import assert from 'node:assert/strict'
import {live} from './live.mjs'

await live(async page=>{
  const results=await page.evaluate(async()=>{
    const {samplePattern}=await import('/src/scene/WishPatterns.js')
    const s=app.scene
    cancelAnimationFrame(s.frame)
    const {density,tree,scene,camera,renderer,wish}=s
    const buffers=density.map(d=>d.geometry.attributes.position.array)
    const check=(ok,label)=>{if(!ok)throw Error(label)}
    const widths=[],result=[]
    for(const level of [2,1,0,2]){
      for(const d of density){
        const prev=d.geometry.drawRange.count
        d.update(level,.21)
        if(d.to!==d.from && d.progress<1) check(d.range.z>0 && d.range.z<1 && d.geometry.drawRange.count>=prev,'mid fade')
        const value=d.range.z
        d.update(level,.5,true)
        check(value===d.range.z,'locked')
        d.update(level,.7)
      }
      check(buffers.every((b,i)=>b===density[i].geometry.attributes.position.array),'persistent VBO')
      for(let j=0;j<4;j++){
        wish.setPattern(j)
        const n=tree.particles.geometry.drawRange.count
        const expected=samplePattern(j,n)
        const {wishTarget,wishColor}=tree.particles.geometry.attributes
        check(expected.positions.every((v,i)=>v===wishTarget.array[i]) &&
          expected.colors.every((v,i)=>v===wishColor.array[i]),'wish position and color identity')
        wish.pose(2.7);s.bloom.render(scene,camera);wish.pose(0)
      }
      const set=new Set(),p=tree.particles.geometry.attributes.position
      for(let i=0;i<tree.particles.geometry.drawRange.count;i++){
        const ring=Math.min(2,Math.floor(p.getY(i)/2.55))
        const oct=Math.floor((Math.atan2(p.getX(i),p.getZ(i))+Math.PI)*4/Math.PI)
        set.add(ring*8+oct)
      }
      check(set.size>=24,'full crown and azimuth coverage')
      renderer.info.autoReset=false
      const frames=[]
      let ts
      for(let i=0;i<70;i++){
        const t=await new Promise(requestAnimationFrame)
        if(i>=10)frames.push(t-ts)
        ts=t
        renderer.info.reset();s.bloom.render(scene,camera)
      }
      widths.push([renderer.domElement.width,s.bloom.levels[0][0].width])
      result.push({level,points:renderer.info.render.points,p95:+frames.sort((a,b)=>a-b)[56].toFixed(2)})
    }
    check(new Set(widths.map(String)).size===1,'fixed DPR and Bloom')
    s.resume()
    return result
  })
  console.log('PASS fixed DPR/Bloom, buffer and lock, 4 patterns x 3 levels',results)
  assert.ok(results[2].points<=results[0].points*.75)
  assert.equal(results[3].points,results[0].points)
})
