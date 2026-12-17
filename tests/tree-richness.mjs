import assert from 'node:assert/strict'
import {live,demo} from './live.mjs'
import {anchors,tiers} from '../src/scene/BranchLayout.js'
import {decorations} from '../src/scene/Decorations.js'
const d=decorations()
assert.equal(tiers.length,23)
assert.equal(new Set(anchors).size,18)
const original=d.crystals.instanceMatrix.array.slice()
d.setQuality(0)
assert.deepEqual(d.crystals.instanceMatrix.array,original)
assert.ok(!d.beads.count && !d.secondary.count)
d.setQuality(2)
assert.ok(d.beads.count && d.secondary.count)
d.revealBaubles(7.65)
assert.equal(d.crystals.count,0)
console.log('PASS deterministic anchors and detail levels')
await live(async p=>{
  await p.waitForFunction(()=>app.scene.photos.children.length===9)
  for(const [width,height] of [[1366,768],[390,844],[844,390]]){
    await p.setViewportSize({width,height})
    await p.waitForFunction(w=>app.scene.camera.aspect===w/innerHeight,width)
    const checks=[]
    for(const turn of [0,1,2]){
      await p.evaluate(n=>{
        const s=app.scene
        s.adaptive.level=innerWidth===1366?2:0
        s.resize()
        s.controls.angle=s.controls.target.angle=n*Math.PI/2
      },turn)
      await p.waitForTimeout(240)
      const result=await p.evaluate(async()=>{
        const s=app.scene
        const {decor,camera,photos,tree,renderer}=s
        const {Matrix4,Vector3}=await import('/src/scene/BranchLayout.js').then(({anchors})=>({
          Matrix4:camera.matrix.constructor,Vector3:anchors[0].constructor}))
        const mat=new Matrix4(),point=new Vector3()
        const visible=[]
        for(let i=0;i<decor.crystals.count;i++){
          decor.crystals.getMatrixAt(i,mat)
          point.setFromMatrixPosition(mat).applyMatrix4(decor.crystals.matrixWorld)
          if(point.z>0) visible.push(point.clone().project(camera).toArray().slice(0,2).map(x=>+x.toFixed(2)))
        }
        const card=photos.children.find(x=>x.visible && x.material.opacity>.5)
        if(card) photos.hover=card
        for(let i=0;i<8;i++) await new Promise(requestAnimationFrame)
        const attr=photos.threads.geometry.attributes.position
        let max=0,n=0
        for(const f of photos.children){
          if(!f.visible || f.material.opacity<=.19) continue
          const start=f.userData.anchor.clone().applyMatrix4(tree.foliage.matrixWorld)
          const end=new Vector3(0,.625,0).applyMatrix4(f.matrixWorld)
          max=Math.max(max,point.fromBufferAttribute(attr,n++).distanceTo(start),point.fromBufferAttribute(attr,n++).distanceTo(end))
        }
        photos.hover=null
        const stage=renderer.domElement
        return {visible,n,max,top:tree.star.position.clone().project(camera).y,active:decor.crystals.count,draw:photos.threads.geometry.drawRange.count}
      })
      assert.ok(result.max<1e-5 && result.top<1 && result.active===10 && result.n===result.draw)
      if(!turn) assert.ok(result.visible.length>=(width===1366?3:2))
      checks.push([result.n,result.max,result.visible.length])
      await p.screenshot({path:'.test-output/upgrade/11-'+width+'-'+turn+'.jpg',quality:92})
    }
    console.log('PASS',width,checks)
  }
  await p.setViewportSize({width:1366,height:768})
  await p.click('#reset')
  await p.setInputFiles('#files',Array.from({length:18},(_,i)=>demo(i)))
  await p.waitForFunction(()=>app.scene.photos.children.length===18&&!app.uploader.busy)
  await p.waitForTimeout(400)
  const pos=await p.evaluate(()=>{
    const {photos,camera,renderer}=app.scene
    return photos.origin(photos.children.find(c=>c.userData.slot===0 && c.visible),camera,renderer.domElement)
  })
  await p.mouse.click(pos.x,pos.y)
  await p.waitForSelector('#viewer[open]')
  await p.click('#exit')
  async function inspect(state){
    for(const [width,height] of [[1366,768],[390,844],[844,390]]){
      await p.setViewportSize({width,height})
      await p.waitForFunction(w=>app.scene.camera.aspect===w/innerHeight,width)
      for(const n of [0,1,2]){
        await p.evaluate(t=>{
          const s=app.scene
          s.adaptive.level=innerWidth===1366?2:0
          s.resize()
          s.controls.angle=s.controls.target.angle=t*Math.PI/2
        },n)
        await p.waitForTimeout(155)
        const got=await p.evaluate(()=>{
          const {camera,photos,renderer}=app.scene
          const active=photos.children.filter(f=>f.visible && f.material.opacity>.8)
          return active.filter(f=>{
            const origin=photos.origin(f,camera,renderer.domElement)
            return photos.pick(origin.x,origin.y,camera,renderer.domElement)===f
          }).length
        })
        if(state==='full') assert.ok(got>=3,'at least three visible cards can be picked at '+[width,n,got])
        else assert.equal(got,0)
        await p.screenshot({path:'.test-output/upgrade/11-'+state+'-'+width+'-'+n+'.jpg',quality:90})
      }
    }
    console.log('PASS',state,'3 sizes x 3 angles, ray picks')
  }
  await inspect('full')
  await p.click('#library')
  await p.click('#clear')
  await p.click('#confirmDelete')
  await p.waitForFunction(()=>!app.scene.photos.threads.visible)
  await p.click('#album [data-close]')
  await inspect('empty')
  console.log('PASS 18 prints, real click, close, empty tree')
})
