import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {demo} from './live.mjs'

const url=process.env.PROD_URL||'http://localhost:4173/christmas-memory-tree/'
const origin=new URL(url).origin
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'})
try{
  for(const mobile of [false,true]){
    const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1366,height:768},
      isMobile:mobile,hasTouch:mobile,reducedMotion:mobile?'reduce':'no-preference'})
    try{
      const p=await ctx.newPage()
      const errors=[],outbound=[],failed=[]
      p.on('pageerror',e=>errors.push(e.message))
      p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
      p.on('request',r=>{if(/^https?:/.test(r.url())&&
        (new URL(r.url()).origin!==origin||r.method()!=='GET'))outbound.push(r.url())})
      p.on('response',r=>{if(r.status()>=400&&new URL(r.url()).origin===origin)failed.push([r.status(),r.url()])})
      const click=id=>mobile?p.tap('#'+id):p.click('#'+id)
      assert.equal((await p.goto(url)).status(),200)
      await p.waitForSelector('nav [data-add]:enabled')
      await p.waitForFunction(()=>!!navigator.serviceWorker.controller)
      if(await p.isVisible('#skipIntro'))await click('skipIntro')
      assert.equal(await p.isVisible('#problem'),false)
      assert.ok(await p.evaluate(()=>!document.querySelector('#stage').getContext('webgl2').isContextLost()))
      assert.equal(await p.locator('#tagsOpen,#tagDialog,#archives,#archive,#zipExport,#installApp').count(),0)
      assert.ok(await p.evaluate(()=>window.dispatchEvent(new Event('beforeinstallprompt',{cancelable:true}))),
        'the page must not intercept browser installation')
      await p.setInputFiles('#files',[demo(0),demo(1),demo(2)])
      await p.waitForFunction(()=>document.querySelector('#count').textContent==='3'&&document.querySelector('nav [data-add]:enabled'))
      await click('library');await click('dateOrder')
      const firstDate=p.locator('.dateLabel').first()
      await firstDate[mobile?'tap':'click']()
      await p.fill('#dateValue','2024-12-24');await click('dateSave')
      await p.waitForSelector('#dateEditor',{state:'hidden'})
      assert.equal(await firstDate.textContent(),'2024-12-24')
      await click('studioOpen')
      assert.deepEqual(await p.locator('.studioList button:visible').evaluateAll(a=>a.filter(x=>x.id!=='updateApp').map(x=>x.id)),
        ['nebulaOpen','storyOpen','wishes'])
      await click('nebulaOpen')
      await p.waitForFunction(()=>!document.querySelector('#nebulaPick').disabled)
      await click('nebulaPick');await p.waitForSelector('#viewer[open]')
      await click('exit');await p.waitForFunction(()=>!document.querySelector('#nebulaPick').disabled)
      await click('nebulaExit');await p.waitForSelector('#nebulaBar',{state:'hidden'})
      await p.reload()
      if(await p.isVisible('#skipIntro'))await click('skipIntro')
      await p.waitForFunction(()=>document.querySelector('#count').textContent==='3')
      await click('library');await click('dateOrder')
      assert.equal(await firstDate.textContent(),'2024-12-24')
      if(mobile)assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
      assert.deepEqual(errors,[])
      assert.deepEqual(failed,[])
      assert.deepEqual(outbound,[])
      console.log('PASS actual production entry, WebGL 2, toolbox, stored photos + date, random reveal and return, offline worker, no runtime/request errors',mobile?'touch-emulation':'desktop',url)
    }finally{await ctx.close()}
  }
}finally{await browser.close()}
