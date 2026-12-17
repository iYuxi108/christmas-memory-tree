import assert from 'node:assert/strict'
import {live} from './live.mjs'
import {openFilm,encode,frame} from './film-fixture.mjs'
import {beatEnvelope} from '../src/scene/BeatEnvelope.js'

const rate=48000,n=rate*6,pcm=new Float32Array(n),wav=Buffer.alloc(44+2*n)
wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8)
wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22)
wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34)
wav.write('data',36);wav.writeUInt32LE(n*2,40)
for(let i=0;i<n;i++){
  const t=(i/rate+.5)%1
  pcm[i]=t<.11?.49*Math.sin(2*Math.PI*100*t)*Math.exp(-12*t):0
  wav.writeInt16LE(Math.round(32000*pcm[i]),44+2*i)
}
const envelope=beatEnvelope({sampleRate:rate,numberOfChannels:1,length:n,getChannelData:()=>pcm})
for(let i=0;i<6;i++){
  assert.equal(envelope(i+.39).beat,0)
  assert.ok(envelope(i+.54).beat>.55&&envelope(i+.54).pulse>.05)
}
await live(async p=>{
  const beats=()=>p.waitForFunction(()=>app.scene.uniforms.starBeat.value>.13,null,{timeout:5200})
  const empty=()=>p.waitForFunction(()=>app.scene.uniforms.starBeat.value===0&&app.scene.uniforms.musicPulse.value===0,null,{timeout:5000})
  const click=id=>p.click('#'+id)
  await click('changeTrack')
  assert.equal(await p.isChecked('#accents'),false)
  await p.check('#accents')
  await p.setInputFiles('#trackFile',{name:'beats.wav',buffer:wav,mimeType:'audio/wav'})
  await p.waitForSelector('#tracks',{state:'hidden'})
  await click('music');await beats()
  const liveTime=await p.evaluate(()=>document.querySelector('#audio').currentTime)
  console.log('First observed live beat',liveTime)
  assert.ok(Math.abs(liveTime%1-.5)<.2)
  await p.evaluate(()=>{const v=document.querySelector('#volume');v.value='0';v.dispatchEvent(new Event('input'))})
  await empty()
  await p.evaluate(()=>{const v=document.querySelector('#volume');v.value='40';v.dispatchEvent(new Event('input'))})
  await beats()
  await click('changeTrack')
  await p.fill('#trackSeek','3.10')
  await p.waitForFunction(()=>document.querySelector('#audio').currentTime>=3.08&&document.querySelector('#audio').currentTime<3.4)
  await beats()
  await p.click('#tracks .close')
  await click('music');await empty()
  console.log('PASS live beat, muted, unmuted, seek, pause')
  await openFilm(p,3,false)
  await p.check('#movieSound');await p.check('#movieSync')
  await p.evaluate(()=>{
    const s=app.scene,original=s.renderAt.bind(s)
    window.trace=[]
    s.renderAt=(t,cue,draw)=>original(t,cue,canvas=>{
      window.trace.push([t,s.uniforms.musicPulse.value,s.uniforms.starBeat.value])
      draw(canvas)
    })
  })
  const traces=[],light=[]
  for(let i=0;i<2;i++){
    await encode(p,false)
    traces.push(await p.evaluate(()=>window.trace.splice(0)))
    const values=[]
    for(const t of [.4,.5667,1.4,1.5667,6.5667,21.5667]){
      const sample=await frame(p,t,'177-'+i)
      values.push(sample.star.luma)
    }
    light.push(values)
  }
  assert.equal(traces[0].length,900);assert.deepEqual(traces[0],traces[1])
  for(let i=0;i<30;i++){
    assert.equal(traces[0][i*30+12][2],0)
    assert.ok(traces[0][i*30+17][2]>.35)
  }
  console.log('two decoded star windows, before beat / beat, cycle / late',light)
  assert.ok(light[0].every((v,i)=>Math.abs(v-light[1][i])<1.5))
  assert.ok(light[0][1]>light[0][0]&&light[0][3]>light[0][2])
  await p.emulateMedia({reducedMotion:'reduce'})
  await click('movieSample');await p.waitForSelector('#movieStill:visible')
  assert.deepEqual(await p.evaluate(()=>window.trace.pop().slice(1)),[0,0])
  await p.uncheck('#movieSound')
  await p.waitForSelector('#movieRender:enabled')
  await click('movieSample');await p.waitForSelector('#movieStill:visible')
  assert.deepEqual(await p.evaluate(()=>window.trace.pop().slice(1)),[0,0])
  assert.deepEqual(await p.evaluate(()=>[window.sources,window.mic]),[1,0])
  console.log('PASS same 900 live render values twice, decoded agreement, reduced and silent still, one source, no microphone')
},{},p=>p.addInitScript(()=>{
  window.sources=window.mic=0
  const original=AudioContext.prototype.createMediaElementSource
  AudioContext.prototype.createMediaElementSource=function(...a){window.sources++;return original.apply(this,a)}
  if(navigator.mediaDevices)navigator.mediaDevices.getUserMedia=()=>{window.mic++;throw Error('unexpected mic')}
}))
