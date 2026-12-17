import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {live,url} from './live.mjs'

const before=process.argv.includes('--before')
const maps=[0,Math.PI/2,Math.PI,Math.PI*1.5]
async function images(p,label,angles){
  const draws=await p.evaluate(async angles=>{
    const s=app.scene
    const file=performance.getEntriesByType('resource').find(r=>new URL(r.name).pathname==='/src/scene/BranchLayout.js')
    const {branches}=await import(file?.name??'/src/scene/BranchLayout.js')
    const fixture=document.createElement('canvas')
    fixture.width=s.renderer.domElement.width
    fixture.height=s.renderer.domElement.height
    const ctx=fixture.getContext('2d',{willReadFrequently:true})
    const {crystals,secondary}=s.decor,xyz=crystals.geometry.getAttribute('position')
    const values=Array.from({length:xyz.count},(_,i)=>xyz.getZ(i))
    const vis=secondary.visible
    const stats={
      thick:+(Math.max(...values)-Math.min(...values)).toFixed(3),
      mounts:Array.from({length:crystals.count},(_,i)=>{
        const a=crystals.instanceMatrix.array
        const [x,y,z]=a.slice(i*16+12,i*16+15)
        return +Math.min(...branches.map(b=>Math.hypot(b.tip.x-x,b.tip.y-y,b.tip.z-z))).toFixed(3)
      }),
      tier:s.adaptive.level,
      primary:crystals.count,
      secondary:secondary.count,
      ambientSnow:s.snow.visible&&s.snow.geometry.drawRange.count>=Math.round(s.profile.snow*.38),
      star:s.tree.star.scale.x===1&&s.uniforms.starGlow.value===1,
      gl:!s.renderer.getContext().isContextLost()
    }
    const snaps=[]
    const render=image=>{
      s.bloom.render(s.scene,s.camera)
      ctx.drawImage(s.renderer.domElement,0,0)
      return image?fixture.toDataURL('image/jpeg',.91):ctx.getImageData(0,0,fixture.width,fixture.height).data
    }
    const base=s.controls.bookmark()
    try{
      for(const [i,angle] of angles.entries()){
        s.controls.cue({angle,pitch:base.pitch,zoom:base.zoom},true)
        s.controls.update(s.camera,0)
        if(!i)await new Promise(requestAnimationFrame)
        const frame=render(true),front=render(false)
        crystals.visible=secondary.visible=false
        const clear=render(false)
        crystals.visible=true;secondary.visible=vis
        let covered=0
        for(let k=0;k<clear.length;k+=4){
          const delta=Math.abs(clear[k]-front[k])+Math.abs(clear[k+1]-front[k+1])+Math.abs(clear[k+2]-front[k+2])
          covered+=delta>35
        }
        snaps.push({angle,covered,frame})
      }
    }finally{
      crystals.visible=true;secondary.visible=vis
      s.controls.restore(base)
    }
    return {stats,snaps}
  },angles)
  for(const [i,{frame}] of draws.snaps.entries())await writeFile(
    '.test-output/upgrade/crystals-'+label+(before?'-before':'')+'-'+i+'.jpg',Buffer.from(frame.split(',')[1],'base64'))
  const {stats,snaps}=draws
  if(!before){
    assert.ok(stats.thick>=.545,JSON.stringify(stats))
    assert.ok(stats.mounts.length===10&&stats.mounts.every(d=>d<=.046),JSON.stringify(stats))
    assert.ok(stats.ambientSnow&&stats.star&&stats.gl,JSON.stringify(stats))
    assert.ok(snaps.every(x=>x.covered>50),JSON.stringify(snaps.map(({angle,covered})=>({angle,covered}))))
  }
  console.log(label,stats,snaps.map(({angle,covered})=>({angle,covered})))
}
await live(p=>images(p,'desktop',maps))
if(!before)await live(async p=>{
  const tap=id=>p.tap('#'+id)
  const low=new URL(url);low.searchParams.set('benchmark','low')
  await p.goto(low.href)
  const {ready}=await import('./live.mjs');await ready(p)
  await images(p,'mobile-low',[Math.PI/2,Math.PI])
  await tap('library');await tap('studioOpen');await tap('nebulaOpen')
  await p.waitForFunction(()=>app.scene.nebula.state==='nebula')
  assert.ok(await p.evaluate(()=>!app.scene.decor.visible&&!app.scene.snow.visible))
  await tap('nebulaExit')
  await p.waitForFunction(()=>app.scene.nebula.state==='tree')
  assert.ok(await p.evaluate(()=>app.scene.decor.crystals.visible&&app.scene.decor.crystals.count===10
    &&app.scene.decor.secondary.count===0&&app.scene.snow.visible&&app.scene.tree.star.scale.x===1))
},{viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
