import assert from 'node:assert/strict'
import {live,ready} from './live.mjs'
import {readFile} from 'node:fs/promises'
const wav=await readFile('public/assets/music/winter.wav')
const probe=p=>p.evaluate(()=>[window.chains,app.scene.uniforms.musicPulse.value,document.querySelector('#audio').currentTime])
const rising=async p=>{
  await p.waitForFunction(()=>app.scene.uniforms.musicPulse.value>.012)
  const [n,level]=await probe(p)
  assert.equal(n,1)
  assert.ok(level<=.17)
  return level
}
const base=p=>p.waitForFunction(()=>app.scene.uniforms.musicPulse.value===0,null,{timeout:5000})
await live(async p=>{
  assert.equal((await probe(p))[0],0)
  await p.click('#music')
  const start=await rising(p)
  await p.waitForTimeout(300)
  const [before,after]=await p.evaluate(()=>{
    const slider=document.querySelector('#volume'),level=app.scene.uniforms.musicPulse
    const before=level.value
    slider.value='0';slider.dispatchEvent(new Event('input'))
    return [before,app.music.sample(.016)]
  })
  assert.ok(before>after&&after>0)
  await base(p)
  await p.fill('#volume','80')
  await rising(p)
  await p.click('#changeTrack')
  await p.uncheck('#pulse')
  await base(p)
  await p.check('#pulse')
  await p.setInputFiles('#trackFile',{name:'my_song.wav',buffer:wav,mimeType:'audio/wav'})
  await p.waitForFunction(()=>document.querySelector('#audio').src.startsWith('blob:'))
  const selected=await rising(p)
  await p.emulateMedia({reducedMotion:'reduce'})
  await base(p)
  await p.emulateMedia({reducedMotion:'no-preference'})
  await p.click('#changeTrack')
  await p.click('#restoreTrack')
  await p.waitForFunction(()=>document.querySelector('#audio').src.endsWith('/winter.wav'))
  const restored=await rising(p)
  await p.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true})
    document.dispatchEvent(new Event('visibilitychange'))
  })
  assert.equal((await probe(p))[1],0)
  await p.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))})
  await rising(p)
  await p.click('#music')
  await base(p)
  await p.click('#music');await rising(p)
  await p.addInitScript(()=>{AudioContext.prototype.createAnalyser=()=>{throw new Error('no meter')}})
  await p.reload();await ready(p)
  await p.click('#music')
  await p.waitForFunction(()=>document.querySelector('#audio').currentTime>.22)
  assert.equal((await probe(p))[1],0)
  assert.ok(await p.isDisabled('#pulse'))
  console.log('PASS 1 chain, smooth mute, pause, reduced motion, hidden, analysis failure, levels',{start,before,after,selected,restored})
},{},p=>p.addInitScript(()=>{
  window.chains=0
  const create=AudioContext.prototype.createMediaElementSource
  AudioContext.prototype.createMediaElementSource=function(...args){window.chains++;return create.apply(this,args)}
}))
