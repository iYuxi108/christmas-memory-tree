import assert from 'node:assert/strict'
import {writeFile,readFile} from 'node:fs/promises'
import {live,demo,url,ready} from './live.mjs'

const before=process.argv.includes('--before')
const compare=process.argv.includes('--compare')
const stem='.test-output/upgrade/night-sky-'
const results={}
for(const mobile of [false,true]){
  const label=mobile?'touch-low':'desktop'
  await live(async p=>{
    const u=new URL(url);u.searchParams.set('benchmark',mobile?'low':'high')
    await p.goto(u.href)
    await ready(p)
    const click=id=>mobile?p.tap('#'+id):p.click('#'+id)
    await p.setInputFiles('#files',[demo(0),demo(1),demo(2)])
    await p.waitForFunction(()=>!app.uploader.busy&&app.uploader.photos.length===3)
    for(const id of ['library','studioOpen','nebulaOpen'])await click(id)
    await p.waitForFunction(()=>app.scene.nebula.state==='nebula'&&app.scene.nebula.memories.idle.visible)
    await p.waitForFunction(()=>!document.querySelector('#toast').textContent)
    const shots=[]
    for(const [name,yaw,pitch] of [['front',0,0],['turned',mobile?-.39:.92,mobile?-.14:.34]]){
      await p.evaluate(({yaw,pitch})=>{
        const n=app.scene.nebula.navigation
        n.yaw=yaw;n.pitch=pitch
      },{yaw,pitch})
      await p.waitForTimeout(140)
      const suffix=label+'-'+name+(before?'-before':'-after')+'.jpg'
      await p.screenshot({path:stem+suffix,quality:97})
      const shot=await p.evaluate(()=>{
        const s=app.scene,n=s.nebula,canvas=document.createElement('canvas')
        const gl=s.renderer.domElement
        canvas.width=gl.width;canvas.height=gl.height
        const ctx=canvas.getContext('2d',{willReadFrequently:true})
        // Capture one actual rendered frame with just the star geometry, so
        // photo rims or viewer controls can't inflate star counts.
        n.memories.visible=false
        try{
          s.bloom.render(s.scene,s.camera)
          ctx.drawImage(gl,0,0)
        }finally{n.memories.visible=true}
        const w=canvas.width,h=canvas.height
        const px=ctx.getImageData(0,0,w,h).data,mask=new Uint8Array(w*h),tiles=Array(60).fill(0)
        let faint=0,mid=0,bright=0,cool=0,warm=0,soft=0
        for(let i=0;i<mask.length;i++){
          const r=px[4*i],g=px[4*i+1],b=px[4*i+2],v=r+g+b
          if(v>=145)soft++
          if(v>=50&&v<135)faint++
          if(v>=135&&v<400)mid++
          if(v>=400)bright++
          if(v>=88&&b>r*1.10)cool++
          if(v>=88&&r>b*1.16)warm++
          if(v>=62){
            mask[i]=1
            const y=Math.floor(i/w)
            tiles[Math.floor(y*6/h)*10+Math.floor((i%w)*10/w)]++
          }
        }
        const q=[]
        let islands=0,tiny=0,big=0
        for(let i=0;i<mask.length;i++)if(mask[i]){
          mask[i]=0;q.length=0;q.push(i)
          for(let j=0;j<q.length;j++){
            const k=q[j],row=Math.floor(k/w)
            for(const y of [row-1,row,row+1])for(const x of [k%w-1,k%w,k%w+1]){
              const n=y*w+x
              if(x>=0&&x<w&&y>=0&&y<h&&mask[n]){mask[n]=0;q.push(n)}
            }
          }
          islands++
          if(q.length<=8)tiny++
          if(q.length>=75)big++
        }
        const sorted=tiles.sort((a,b)=>a-b)
        return {w,h,faint,mid,bright,cool,warm,tiny,islands,big,soft,
          empty:tiles.filter(x=>x===0).length,contrast:sorted[51]/Math.max(sorted[9],1)}
      })
      shots.push({view:name,...shot})
      if(!before){
        assert.ok(shot.islands>220&&shot.tiny>150,JSON.stringify(shot))
        assert.ok(shot.empty<=(mobile?2:0)&&shot.contrast>1.35,JSON.stringify(shot))
        assert.ok(shot.cool>25&&shot.warm>25&&shot.bright<shot.w*shot.h*.0022,JSON.stringify(shot))
        assert.ok(shot.soft<shot.w*shot.h*.075,JSON.stringify(shot))
      }
    }
    const runtime=await p.evaluate(async()=>{
      const n=app.scene.nebula,s=app.scene,geometry=n.cloud.stars.geometry
      const field=geometry.attributes.field,kind=[0,0,0]
      const count=geometry.drawRange.count
      if(field)for(let i=0;i<count;i++)kind[field.getX(i)]++
      let last=performance.now()
      const dt=[]
      for(let i=0;i<65;i++){
        const now=await new Promise(requestAnimationFrame)
        if(i>4)dt.push(now-last)
        last=now
      }
      dt.sort((a,b)=>a-b)
      return {kind,count,quality:s.adaptive.level,p95:+dt[56].toFixed(2),calls:s.renderer.info.render.calls,
        gl:!s.renderer.getContext().isContextLost(),clock:n.navigation.autoClock,
        idle:n.memories.idle.visible&&!s.photos.visible&&!n.memories.draw.visible}
    })
    if(!before){
      assert.deepEqual([runtime.quality,runtime.count],mobile?[0,10600]:[2,25500])
      assert.ok(runtime.kind[1]>(mobile?2800:8400)&&runtime.kind[2]>40&&runtime.kind[0]===(mobile?7400:16400))
      assert.ok(runtime.gl&&runtime.idle&&runtime.clock===0&&runtime.calls<=15)
      assert.ok(runtime.p95<(mobile?44:52),JSON.stringify(runtime))
    }
    results[label]={shots,runtime}
    await click('nebulaExit')
    await p.waitForFunction(()=>!app.scene.nebula.active&&app.scene.tree.visible&&app.scene.snow.visible&&app.scene.decor.visible)
    assert.ok(await p.evaluate(()=>app.scene.decor.crystals.geometry.getAttribute('position').count>0))
  },{viewport:mobile?{width:390,height:844}:{width:1716,height:878},hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce'})
}
console.log(before?'Actual WebGL baseline':'Actual WebGL revised sky',JSON.stringify(results,null,2))
if(compare&&!before){
  const old=JSON.parse(await readFile(stem+'before.json','utf8'))
  for(const [label,value] of Object.entries(results))for(const [i,shot] of value.shots.entries()){
    const base=old[label].shots[i]
    assert.deepEqual([shot.view,shot.w,shot.h],[base.view,base.w,base.h])
    assert.ok(shot.tiny>base.tiny*1.28,JSON.stringify({label,base,shot}))
    assert.ok(shot.faint>base.faint*1.16,JSON.stringify({label,base,shot}))
  }
}
await writeFile(stem+(before?'before':'after')+'.json',JSON.stringify(results,null,2)+'\n')
