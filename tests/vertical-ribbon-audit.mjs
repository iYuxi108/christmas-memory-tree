import assert from 'node:assert/strict'
import {Input, ALL_FORMATS, BufferSource} from 'mediabunny'
import {readFile} from 'node:fs/promises'
import {live} from './live.mjs'
import {openFilm,encode,frame,cancel,pose,restored} from './film-fixture.mjs'

for(const n of [3,6])await live(async p=>{
  await openFilm(p,n)
  const bookmark=await pose(p)
  await p.selectOption('#movieLayout','tall')
  await p.selectOption('#movieStyle','ribbon')
  await p.check('#movieSound')
  await p.waitForSelector('#movieRender:enabled')
  assert.equal(await p.inputValue('#movieFormat'),'mp4')
  assert.equal(await p.inputValue('#movieLayout'),'tall')
  assert.equal(await p.inputValue('#movieStyle'),'ribbon')
  await cancel(p);await restored(p,bookmark)
  await encode(p,true)
  const ready=p.waitForEvent('download')
  await p.click('#movieFile')
  const file=await ready
  assert.equal(file.suggestedFilename(),'Christmas-Story-9x16.mp4')
  const bytes=await readFile(await file.path())
  console.log('actual downloaded MP4 byte count',n,bytes.length)
  const input=new Input({source:new BufferSource(bytes),formats:ALL_FORMATS})
  let meta
  try{
    const video=await input.getPrimaryVideoTrack()
    const audio=await input.getPrimaryAudioTrack()
    const stats=await video.computePacketStats()
    meta={
      width:await video.getDisplayWidth(),height:await video.getDisplayHeight(),video:await video.getCodec(),audio:await audio?.getCodec(),
      videoSeconds:await video.computeDuration(),audioSeconds:await audio?.computeDuration(),count:stats.packetCount,fps:stats.averagePacketRate,
    }
    console.log('actual selected options, download bytes and parsed media',n,meta)
    assert.deepEqual([meta.width,meta.height,meta.video,meta.audio,meta.count],[1080,1920,'avc','aac',900])
    assert.ok(Math.abs(meta.fps-30)<.1&&Math.abs(meta.videoSeconds-30)<.04&&Math.abs(meta.audioSeconds-meta.videoSeconds)<.075)
  }finally{input.dispose()}
  const samples=[]
  const stops=Array.from({length:n},(_,i)=>+(4+(i+.5)*19/n).toFixed(2))
  for(const t of [2,...stops,24,26,28.6,29.1]){
    const metrics=await frame(p,t,'182-audit-'+n)
    assert.ok(metrics.tree.luma>22&&metrics.print.luma>25)
    samples.push({t,blessing:metrics.top.warm,sky:metrics.sky.warm,photo:metrics.print.luma})
  }
  console.log('opening, all stops, blessing and finale',n,samples)
  const at=t=>samples.find(f=>f.t===t)
  assert.ok(at(26).blessing>at(2).blessing+200)
  assert.ok(at(28.6).blessing>at(26).blessing*.9&&at(28.6).sky>at(26).sky+30)
  const rms=await p.evaluate(async()=>{
    const v=document.querySelector('#moviePreview')
    const c=new OfflineAudioContext(2,48000,48000)
    const b=await c.decodeAudioData(await (await fetch(v.src)).arrayBuffer())
    return Math.sqrt(b.getChannelData(0).slice(48000,96000).reduce((sum,s)=>sum+s*s,0)/48000)
  })
  assert.ok(rms>.005)
  console.log('audio audible, RMS',rms)
  await restored(p,bookmark)
  await p.click('#moviePanel .close')
  await p.waitForFunction(()=>!document.querySelector('#moviePreview').hasAttribute('src'))
})
