import assert from 'node:assert/strict'
import {live} from './live.mjs'
import {openFilm,out} from './film-fixture.mjs'

for(const n of [3,6])await live(async p=>{
  const click=id=>p.click('#'+id)
  const reopen=async()=>{await click('library');await click('studioOpen');await click('storyOpen');await p.waitForSelector('#storyEditor[open]')}
  const shown=i=>p.waitForFunction(i=>!app.story.loading&&app.story.index===i&&app.story.screen.open&&storyPhoto.naturalWidth>0,i)
  const start=async mode=>{await p.selectOption('#storyTransition',mode);await click('storyStart');await shown(0)}
  const finished=async()=>{
    await click('storyExit')
    await p.waitForFunction(()=>app.scene.photos.children.length===app.uploader.photos.length)
    assert.ok(await p.evaluate(()=>!app.story.previous&&!app.story.current&&storyBlend.width===0&&!storyPhoto.hasAttribute('src')))
  }
  const sample=async()=>p.evaluate(async()=>{
    const a=[]
    let t=await new Promise(requestAnimationFrame)
    for(let i=0;i<66;i++){
      if(i===0||i===33)storyNext.click()
      const now=await new Promise(requestAnimationFrame)
      a.push(now-t);t=now
    }
    a.sort((x,y)=>x-y)
    return [a[32],a[62]]
  })
  await openFilm(p,n,false)
  await p.click('#moviePanel .close')
  assert.equal(await p.inputValue('#storyTransition'),'cut')
  await start('cut')
  const plain=await sample(p)
  await finished()
  await reopen();await start('dust')
  const dust=await sample(p)
  console.log('n, P50/P95 ms original vs dust',n,plain,dust)
  assert.ok(dust[1]<Math.max(2.3*plain[1],58))
  await finished()
  await reopen()
  assert.equal(await p.inputValue('#storyTransition'),'dust')
  await start('dust')
  await p.evaluate(()=>{app.scene.adaptive.level=2;app.scene.adaptive.pause(5000);app.scene.resize()})
  await click('storyNext');await shown(1)
  await p.waitForFunction(()=>app.story.elapsed>.135&&app.story.previous)
  await p.evaluate(()=>storyPause.click())
  const get=()=>p.evaluate(()=>[app.story.elapsed,storyBlend.dataset.mode,storyBlend.toDataURL().length])
  const paused=await get()
  assert.equal(paused[1],'dust')
  await p.waitForTimeout(340)
  assert.deepEqual(await get(),paused)
  await p.screenshot({path:out+'178-web-'+n+'.jpg'})
  await click('storyPause')
  await p.waitForFunction(()=>!app.story.previous)
  assert.ok(await p.evaluate(()=>storyBlend.hidden&&storyPhoto.naturalWidth>0))
  await p.evaluate(()=>{
    const decode=HTMLImageElement.prototype.decode
    HTMLImageElement.prototype.decode=async function(){await new Promise(r=>setTimeout(r,225));return decode.call(this)}
    window.oldImage=storyPhoto.src
    storyNext.click();storyNext.click();storyPrev.click()
  })
  await p.waitForTimeout(95)
  assert.ok(await p.evaluate(()=>!storyPhoto.hidden&&storyPhoto.src===window.oldImage&&storyPhoto.naturalWidth))
  await shown(2)
  await p.waitForFunction(()=>!app.story.previous)
  assert.ok(await p.evaluate(()=>storyPhoto.src===app.uploader.photos[2].url))
  await p.evaluate(()=>{storyNext.click();storyExit.click()})
  await p.waitForTimeout(380)
  assert.ok(await p.evaluate(()=>!app.story.screen.open&&!app.story.current&&!storyPhoto.hasAttribute('src')))
  for(const profile of ['low','reduce','fade']){
    await p.emulateMedia({reducedMotion:profile==='reduce'?'reduce':'no-preference'})
    await reopen();await start(profile==='fade'?'fade':'dust')
    await p.evaluate(low=>{app.scene.adaptive.level=low?0:2;app.scene.resize()},profile==='low')
    await click('storyNext');await shown(1)
    assert.equal(await p.locator('#storyBlend').getAttribute('data-mode'),'fade')
    await p.waitForFunction(()=>!app.story.previous)
    const duration=await p.evaluate(()=>app.story.elapsed)
    assert.ok(duration>=.55&&duration<.85)
    await finished()
  }
  console.log('PASS paused and resumed, rapid queue, slow decode, canceled decode, no stale photo, fade/reduced/low, canvas released',n)
})
