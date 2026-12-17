import assert from 'node:assert/strict'
import {live,ready} from './live.mjs'
await live(async p=>{
  const editor=async()=>{
    await p.click('#library');await p.click('#studioOpen');await p.click('#wishes')
  }
  const save=async()=>{
    await p.click('#wishSave');await p.waitForSelector('#wishEditor',{state:'hidden'})
    await p.click('#studio .close');await p.click('#album .close')
  }
  await editor()
  const value='冬日✨e\u0301👩‍👧<img src=x>一路相伴永远快乐'
  const clipped=[...new Intl.Segmenter('zh',{granularity:'grapheme'}).segment(value)].slice(0,24).map(x=>x.segment).join('')
  await p.fill('#wishText',value.repeat(2))
  assert.equal(await p.textContent('#wishPreview'),clipped)
  assert.equal(await p.textContent('#wishCount'),'24 / 24')
  assert.equal(await p.locator('#wishPreview img').count(),0)
  await save()
  await p.reload();await ready(p)
  await p.evaluate(()=>app.wish.loading)
  assert.equal(await p.evaluate(()=>app.scene.wish.message),clipped)
  await p.evaluate(()=>app.scene.wish.start())
  await p.waitForSelector('#wishCaption:visible')
  assert.equal(await p.textContent('#wishCaption'),clipped)
  assert.equal(await p.locator('#wishCaption img').count(),0)
  await p.waitForFunction(()=>!app.scene.wish.active&&app.scene.photos.visibility===1)
  await p.emulateMedia({reducedMotion:'reduce'})
  await p.evaluate(()=>app.scene.wish.start())
  await p.waitForSelector('#wishCaption:visible')
  assert.equal(await p.evaluate(()=>app.scene.uniforms.wishTime.value),2.7)
  await p.waitForFunction(()=>!app.scene.wish.active)
  await editor()
  await p.click('#wishClear');await save()
  await p.reload();await ready(p)
  await p.evaluate(()=>app.wish.loading)
  assert.equal(await p.evaluate(()=>app.storage.get('wish')),undefined)
  for(let i=0;i<4;i++){
    const result=await p.evaluate(i=>{
      const w=app.scene.wish
      w.start();w.setPattern(i);w.update(.05)
      const text=document.getElementById('wishCaption').textContent
      w.finish()
      return [text,app.scene.uniforms.wishTime.value,app.scene.photos.visibility]
    },i)
    assert.deepEqual(result,['',0,1])
  }
  console.log('PASS 24 graphemes, safe text, reload, motion + static captions, clear, four patterns restored')
},{viewport:{width:390,height:844}})
