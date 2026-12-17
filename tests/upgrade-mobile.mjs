import {chromium} from 'playwright-core'
import {demo} from './live.mjs'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'})
const url=process.env.PROD_URL||'http://localhost:4173/christmas-memory-tree/'
const errors=[],outbound=[]
const origin=new URL(url).origin
try{
  const p=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce',isMobile:true,hasTouch:true})
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  p.on('request',req=>{if(/^https?:/.test(req.url())&&(new URL(req.url()).origin!==origin||req.method()!=='GET'))outbound.push(new URL(req.url()).hostname)})
  await p.goto(url)
  await p.waitForFunction(()=>navigator.serviceWorker.controller&&document.querySelector('nav [data-add]:enabled'))
  await p.setInputFiles('#files',Array.from({length:20},(_,i)=>demo(i)))
  await p.waitForFunction(()=>document.querySelector('#count').textContent==='20'&&document.querySelector('nav [data-add]:enabled'))
  await p.context().setOffline(true)
  await p.reload()
  await p.waitForFunction(()=>document.querySelector('#count').textContent==='20')
  assert.equal(await p.locator('#installApp').count(),0)
  const click=id=>p.tap('#'+id)
  await click('library');await click('studioOpen')
  assert.deepEqual(await p.locator('.studioList button:visible').evaluateAll(rows=>rows.map(el=>el.id).filter(id=>id!=='updateApp')),['nebulaOpen','storyOpen','wishes'])
  const check=()=>p.evaluate(()=>[...document.querySelectorAll('dialog[open]')].filter(d=>d.scrollWidth>d.clientWidth+2).map(d=>d.id))
  for(const [width,height] of [[280,510],[844,390],[390,844]]){
    await p.setViewportSize({width,height})
    for(const [button,panel] of [['wishes','wishEditor'],['storyOpen','storyEditor']]){
      await click(button)
      await p.waitForSelector('#'+panel+':visible')
      assert.deepEqual(await check(),[],'overflow '+width+' '+panel)
      await p.tap('#'+panel+' .close')
    }
    console.log('PASS toolbox layout',width,height)
  }
  await click('storyOpen')
  for(const i of [0,19,3,18,1,11])await p.locator('#storyGrid button').nth(i).tap()
  await click('storyExport')
  await p.waitForSelector('#movieRender:enabled')
  await click('movieRender')
  await p.waitForFunction(()=>!document.querySelector('#movieRender').disabled,null,{timeout:360000})
  assert.match(await p.textContent('#movieStatus'),/已生成/)
  await p.waitForFunction(()=>document.querySelector('#moviePreview').videoWidth===1920&&document.querySelector('#moviePreview').videoHeight===1080)
  const duration=await p.locator('#moviePreview').evaluate(v=>v.duration)
  assert.ok(Math.abs(duration-30)<.06)
  assert.deepEqual(await check(),[])
  await p.tap('#moviePanel .close');await p.tap('#storyEditor .close')
  await p.tap('#studio .close')
  assert.match(await p.locator('#album .page').first().textContent(),/正在树上/)
  assert.deepEqual(outbound,[])
  assert.deepEqual(errors,[])
  console.log('PASS offline production path, 6 cross-page photos, 1080p 30 s silent export and restored page; no uploads, external requests or errors')
}finally{await browser.close()}
