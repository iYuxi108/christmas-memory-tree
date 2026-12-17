import assert from 'node:assert/strict'
import {Input,ALL_FORMATS,BufferSource} from 'mediabunny'
import {readFile,writeFile} from 'node:fs/promises'
import {live,demo} from './live.mjs'

const tall=process.env.TEST_PORTRAIT==='1'
const prefix='.test-output/upgrade/'+(tall?'171-tall':'15')
async function verify(path,kind,duration,withMusic){
  const data=await readFile(path)
  if(kind==='mp4')assert.equal(data.toString('ascii',4,8),'ftyp')
  else assert.equal(data.readUInt32BE(0),0x1a45dfa3)
  const input=new Input({source:new BufferSource(data),formats:ALL_FORMATS})
  try{
    const video=await input.getPrimaryVideoTrack()
    const audio=await input.getPrimaryAudioTrack()
    const stats=await video.computePacketStats()
    const actual={kind,bytes:data.byteLength,codec:await video.getCodec(),audio:await audio?.getCodec(),
      width:await video.getDisplayWidth(),height:await video.getDisplayHeight(),
      videoSeconds:await video.computeDuration(),audioSeconds:await audio?.computeDuration(),...stats}
    console.log('Parsed local video',actual)
    assert.equal(actual.width,tall?1080:1920);assert.equal(actual.height,tall?1920:1080)
    assert.ok(Math.abs(actual.videoSeconds-duration)<.04)
    assert.equal(stats.packetCount,duration*30)
    assert.ok(Math.abs(stats.averagePacketRate-30)<.1)
    assert.equal(!!audio,withMusic)
    if(audio)assert.ok(Math.abs(actual.audioSeconds-actual.videoSeconds)<.075)
  }finally{input.dispose()}
}

await live(async p=>{
  p.setDefaultTimeout(26000)
  p.on('pageerror',e=>console.log('runtime',e.message))
  p.on('console',m=>{if(m.type()==='error')console.log(m.text())})
  const click=id=>p.click('#'+id)
  await p.setInputFiles('#files',[demo(0),demo(1),demo(2)])
  await p.waitForFunction(()=>!app.uploader.busy&&app.uploader.photos.length===3)
  await click('library');await click('studioOpen');await click('wishes')
  await p.fill('#wishText','愿每一颗星都照亮你')
  await click('wishSave')
  await click('storyOpen')
  for(const i of [0,1,2])await p.locator('#storyGrid button').nth(i).click()
  for(const [i,caption] of ['初见 · 小狗','雪山的冬日','一起看日落'].entries())
    await p.locator('#storyShots input').nth(i).fill(caption)
  await click('storyExport')
  await p.waitForSelector('#movieRender:enabled')
  assert.equal(await p.inputValue('#movieLayout'),'wide')
  if(tall)await p.selectOption('#movieLayout','tall')
  await p.waitForSelector('#movieRender:enabled')
  for(const time of ['2','15','28.8']){
    await p.selectOption('#movieTime',time)
    await click('movieSample')
    await p.waitForSelector('#movieStill:visible')
    assert.deepEqual(await p.locator('#movieStill').evaluate(c=>[c.width,c.height,!!app.scene.capture]),tall?[540,960,false]:[960,540,false])
  }
  const kinds=await p.evaluate(()=>Array.from(document.querySelectorAll('#movieFormat option'),o=>o.value))
  console.log('Silent formats',kinds)
  assert.equal(kinds[0],'mp4')
  assert.match(await p.textContent('#moviePanel'),/1080p .*30 fps .*30 秒/)
  assert.equal(await p.locator('#movieProgress').evaluate(x=>x.max),900)
  const before=await p.evaluate(()=>app.scene.controls.bookmark())
  await click('movieRender')
  await p.waitForFunction(()=>document.getElementById('movieProgress').value>=8)
  assert.deepEqual(await p.evaluate(()=>[app.scene.renderer.domElement.width,app.scene.renderer.domElement.height]),[1080,1080])
  await click('movieStop')
  await p.waitForSelector('#movieRender:enabled')
  assert.match(await p.textContent('#movieStatus'),/取消/)
  assert.equal(await p.isVisible('#movieFile'),false)
  assert.ok(await p.evaluate(()=>!app.scene.capture))
  await p.check('#movieSound')
  await p.waitForSelector('#movieRender:enabled')
  const outputKind=await p.inputValue('#movieFormat')
  const started=Date.now()
  await click('movieRender')
  await p.waitForFunction(()=>!document.querySelector('#movieRender').disabled,null,{timeout:360000})
  console.log('Encode elapsed (s)',(Date.now()-started)/1000)
  assert.equal(await p.locator('#movieProgress').evaluate(x=>x.value),900)
  assert.match(await p.textContent('#movieStatus'),/已生成/)
  await p.waitForFunction(()=>document.querySelector('#moviePreview').readyState>=1)
  const full=prefix+'-full.'+outputKind
  const download=p.waitForEvent('download')
  await click('movieFile');await (await download).saveAs(full)
  await verify(full,outputKind,30,true)
  const ids=await p.evaluate(()=>app.story.plan.map(shot=>shot.id))
  assert.deepEqual(ids,[3,2,1])
  const positions=[],gold=[]
  for(const second of [.15,.73,2,15,28]){
    const {url,mean,side,ink}=await p.evaluate(async ([second,tall])=>{
      const v=document.querySelector('#moviePreview')
      await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(new Error('Missing frame at '+second)),6000)
        v.onerror=reject
        function shown(now,meta){
          if(Math.abs(meta.mediaTime-second)<.07){clearTimeout(timer);resolve()}
          else v.requestVideoFrameCallback(shown)
        }
        v.requestVideoFrameCallback(shown)
        v.currentTime=second
      })
      const c=document.createElement('canvas')
      c.width=v.videoWidth;c.height=v.videoHeight
      const ctx=c.getContext('2d')
      ctx.drawImage(v,0,0)
      function color(x,y,w,h){
        const values=ctx.getImageData(x,y,w,h).data
        const sum=[0,0,0]
        for(let i=0;i<values.length;i+=4)for(let j=0;j<3;j++)sum[j]+=values[i+j]
        return sum.map(x=>Math.round(x/w/h))
      }
      // High luminance warm lettering, excluding the star and the photo.
      const top=ctx.getImageData(tall?280:1120,tall?84:18,520,82).data
      let ink=0
      for(let i=0;i<top.length;i+=4)if(top[i]>188&&top[i+1]>150&&top[i+2]>65)ink++
      return {url:c.toDataURL('image/jpeg',.9),ink,mean:tall?color(345,1175,390,390):color(220,255,462,462),side:tall?color(315,351,422,468):color(1155,285,422,468)}
    },[second,tall])
    if(second>=2)positions.push(mean)
    gold.push(ink)
    assert.ok(side.reduce((a,b)=>a+b)>60,'tree region should not be black')
    await writeFile(prefix+'-frame-'+second+'.jpg',Buffer.from(url.split(',')[1],'base64'))
  }
  console.log('Crown ink pixels at .15/.73/2/15/28 s',gold)
  assert.ok(gold[1]>gold[0]+100&&gold.slice(2).every(n=>n>gold[0]+500))
  console.log('Decoded moments, 2/15/28 seconds',positions)
  assert.ok(positions[0][0]>positions[0][2]&&positions[1][2]>positions[0][2]+45&&positions[2][0]>positions[2][2])
  const sound=await p.evaluate(async()=>{
    const video=document.querySelector('#moviePreview')
    video.muted=true
    await video.play()
    await new Promise(resolve=>setTimeout(resolve,400))
    video.pause()
    const ctx=new OfflineAudioContext(2,48000*30,48000)
    const buf=await ctx.decodeAudioData(await (await fetch(video.src)).arrayBuffer())
    const data=buf.getChannelData(0)
    const rms=(a,b)=>{
      let square=0
      for(let j=a;j<b;j++)square+=data[j]*data[j]
      return Math.sqrt(square/(b-a))
    }
    return {start:rms(0,900),body:rms(10000,94000),end:rms(data.length-900,data.length),time:video.currentTime}
  })
  console.log('Audio and playback',sound)
  assert.ok(sound.body>.003&&sound.end<sound.body&&sound.start<sound.body&&sound.time>28.1)
  const after=await p.evaluate(()=>app.scene.controls.bookmark())
  assert.deepEqual(after.target,before.target)
  for(const key of ['angle','pitch','zoom'])assert.ok(Math.abs(before[key]-after[key])<1e-8,'restored '+key)
  await p.click('#moviePanel .close')
  await p.waitForFunction(()=>!document.querySelector('#moviePreview').hasAttribute('src'))
  const shortKind=kinds.includes('webm')?'webm':kinds[0]
  const result=await p.evaluate(async ([format,tall])=>{
    const api=await import('/src/export/StoryVideo.js')
    const blob=await api.movie({plan:app.story.plan,uploader:app.uploader,wish:app.wish.text,
      format,portrait:tall,signal:new AbortController().signal,seconds:2})
    const a=document.createElement('a')
    a.href=URL.createObjectURL(blob);a.id='testExport';a.download='test.'+format;a.textContent='下载短片'
    document.getElementById('storyEditor').prepend(a)
    const encoder=window.VideoEncoder
    window.VideoEncoder=undefined
    const list=await api.formats()
    window.VideoEncoder=encoder
    return [list.length,!!app.scene.capture,app.scene.renderer.domElement.width===Math.round(1366*app.scene.quality)]
  },[shortKind,tall])
  assert.deepEqual(result,[0,false,true])
  const next=p.waitForEvent('download')
  await p.click('#testExport')
  const path=prefix+'-short.'+shortKind
  await (await next).saveAs(path)
  await verify(path,shortKind,2,false)
  await p.evaluate(()=>{const a=document.getElementById('testExport');URL.revokeObjectURL(a.href);a.remove()})
  const failure=await p.evaluate(async()=>{
    const api=await import('/src/export/StoryVideo.js')
    try{
      await api.movie({plan:app.story.plan,uploader:app.uploader,music:'data:audio/wav;base64,AAAA',
        format:'mp4',signal:new AbortController().signal,seconds:1})
      return null
    }catch(err){return [err.userMessage,!!app.scene.capture]}
  })
  assert.deepEqual(failure,['无法读取当前音乐，请换曲或取消配乐重试。',false])
  console.log('PASS corrupt soundtrack rejected without camera takeover')
  console.log('PASS cancellation, immediate restart, actual download, A/V length, decoded frames, cleanup, no encoders, camera')
})
