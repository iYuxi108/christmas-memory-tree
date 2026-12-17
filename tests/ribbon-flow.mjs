import assert from 'node:assert/strict'
import {ChristmasTree} from '../src/scene/ChristmasTree.js'
import {live} from './live.mjs'
const tree=new ChristmasTree({time:{value:0},height:{value:1}},{particles:16200,modest:true})
const {curve,children}=tree.ribbon
const tube=children[0].geometry,lights=children[1]
const data=lights.material.uniforms.ribbonTable.value.image.data
const path=curve.getSpacedPoints(640)
const steps=path.slice(1).map((p,i)=>p.distanceTo(path[i]))
const ratio=Math.max(...steps)/Math.min(...steps)
for(const [i,p] of path.entries()){
  assert.ok(p.distanceTo(p.clone().fromArray(data,i*4))<1e-5)
  assert.ok(curve.getTangentAt(i/640).distanceTo(p.clone().fromArray(data,(i+641)*4))<1e-5)
  const ring=p.clone().set(0,0,0)
  for(let j=0;j<5;j++)ring.add(p.clone().fromBufferAttribute(tube.attributes.position,i*6+j))
  assert.ok(ring.divideScalar(5).distanceTo(p)<1e-5)
}
console.log('PASS tube center, tangent and 641 GPU knots; max/min',ratio)
assert.ok(ratio<1.04)
await live(async p=>{
  await p.waitForFunction(()=>app.scene.photos.children.length===9)
  for(const width of [1366,390]){
    await p.setViewportSize({width,height:width===390?844:768})
    for(let i=0;i<3;i++){
      await p.evaluate(n=>{
        const s=app.scene
        s.adaptive.level=innerWidth===390?0:2
        s.resize()
        s.controls.angle=s.controls.target.angle=n*Math.PI/2
      },i)
      await p.waitForTimeout(350)
      await p.screenshot({path:'.test-output/upgrade/13-'+width+'-'+i+'.jpg',quality:92})
      const changed=await p.evaluate(async()=>{
        const {tree,camera,renderer}=app.scene
        const gl=renderer.getContext(), w=gl.drawingBufferWidth,h=gl.drawingBufferHeight
        const points=tree.ribbon.children.find(o=>o.isPoints)
        const read=()=>{
          renderer.render(points,camera)
          const pixels=new Uint8Array(w*h*4)
          gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
          return pixels
        }
        const a=read()
        for(let i=0;i<8;i++) await new Promise(requestAnimationFrame)
        const b=read()
        let n=0
        for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])>10)n++
        return n
      })
      console.log('Ribbon pixels changed',width,i,changed)
      assert.ok(changed>100)
    }
  }
})
