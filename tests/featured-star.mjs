import assert from 'node:assert/strict'
import {live,demo,ready} from './live.mjs'
import {encode,frame} from './film-fixture.mjs'
async function star(p,touch){
  const pt=await p.evaluate(()=>{
    const {camera,tree,renderer}=app.scene
    const a=tree.star.position.clone().project(camera)
    return [(1+a.x)*renderer.domElement.clientWidth/2,(1-a.y)*renderer.domElement.clientHeight/2]
  })
  if(touch)await p.touchscreen.tap(...pt)
  else await p.mouse.click(...pt)
  await p.waitForFunction(()=>app.scene.wish.active)
}
for(const touch of [true,false])await live(async p=>{
  const btn=id=>touch?p.tap('#'+id):p.click('#'+id)
  const select=p.locator('.feature').last()
  const change=async active=>{
    if(touch)await select.tap()
    else await select.click()
    await p.waitForFunction(on=>!!app.uploader.featured===on&&!app.uploader.busy,active)
    assert.equal(await select.getAttribute('aria-pressed'),String(active))
  }
  await p.setInputFiles('#files',[0,1,2,3].map(demo))
  await p.waitForFunction(()=>!app.uploader.busy&&app.uploader.photos.length===4)
  await star(p,touch)
  await p.waitForFunction(()=>!app.scene.wish.active)
  assert.ok(!await p.isVisible('#viewer'))
  await btn('library');await change(true);await change(false);await change(true)
  await btn('studioOpen');await btn('wishes')
  await p.fill('#wishText','今晚最闪亮的是你')
  await btn('wishSave')
  await p.waitForFunction(()=>!document.querySelector('#wishEditor').open&&app.wish.text==='今晚最闪亮的是你')
  await p.reload();await ready(p)
  await p.evaluate(()=>app.wish.loading)
  assert.equal(await p.evaluate(()=>app.wish.text),'今晚最闪亮的是你')
  assert.equal(await p.evaluate(()=>app.uploader.featured.id),1)
  await star(p,touch)
  await p.waitForFunction(()=>document.querySelector('#wishCaption').textContent==='今晚最闪亮的是你')
  assert.ok(!await p.isVisible('#viewer'))
  await p.waitForSelector('#viewer[open]')
  assert.deepEqual(await p.evaluate(()=>[app.viewer.item.id,app.scene.wish.active,document.querySelector('#wishCaption').textContent]),[1,false,''])
  await p.screenshot({path:'.test-output/upgrade/174-'+touch+'.jpg'})
  await btn('exit');await p.waitForFunction(()=>!app.viewer.item)
  await btn('library')
  await p.locator('.preview').first().click();await p.waitForSelector('#viewer[open]')
  assert.equal(await p.evaluate(()=>app.viewer.item.id),4)
  await btn('exit');await p.waitForFunction(()=>!app.viewer.item)
  if(!touch){
    await btn('studioOpen');await btn('storyOpen')
    for(let i=0;i<3;i++)await p.locator('#storyGrid button').nth(i).click()
    await btn('storyExport');await p.waitForSelector('#movieRender:enabled')
    assert.ok(!await p.isChecked('#movieFeature'))
    assert.ok(await p.evaluate(()=>app.story.plan.every(s=>s.id!==1)))
    for(const tall of [false,true]){
      const results=[]
      for(const on of [false,true]){
        await p.setChecked('#movieFeature',on)
        await encode(p,tall)
        const a=await frame(p,26,'174-'+tall+'-'+on)
        const b=await frame(p,29,'174-'+tall+'-'+on)
        assert.ok(a.top.warm>420&&b.top.warm>420)
        results.push([a.print.luma,b.print.luma])
        assert.ok(await p.evaluate(()=>app.scene.photos.excludeId===undefined))
      }
      console.log('Main photo, tall, off/on, luminance at 26,29 s',tall,results)
      assert.ok(Math.abs(results[0][1]-results[1][1])>5)
      assert.ok(Math.abs(results[0][0]-results[1][0])<1)
    }
    await p.click('#moviePanel .close');await p.click('#storyEditor .close');await p.click('#studio .close')
  }
  await p.locator('.remove').last().click();await btn('confirmDelete')
  await p.waitForFunction(()=>!app.uploader.busy&&app.uploader.photos.length===3)
  assert.equal(await p.evaluate(()=>app.storage.get('featured')),undefined)
  await p.click('#album .close')
  await star(p,touch);await p.waitForFunction(()=>!app.scene.wish.active)
  assert.equal(await p.isVisible('#viewer'),false)
  console.log('PASS main unset, set, unset, reload, greeting before reveal, close, album, delete fallback. Touch:',touch)
},touch?{hasTouch:true,isMobile:true,viewport:{width:390,height:844},reducedMotion:'reduce'}:{})
