import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'

export const url=process.env.TEST_URL || 'http://localhost:5173/'
export const demo=i=>'src/images/examples/0'+(i%9+1)+'.webp'
export async function live(test,options={},prepare){
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'})
  const errors=[]
  try{
    const page=await browser.newPage({viewport:{width:1366,height:768},...options})
    page.context().on('page',watch)
    function watch(p){
      p.on('pageerror',e=>errors.push(e.message))
      p.on('console',m=>{if(m.type()==='error') errors.push(m.text())})
    }
    watch(page)
    if(prepare) await prepare(page)
    await page.goto(url)
    await ready(page)
    await test(page,browser)
    assert.deepEqual(errors,[])
    console.log('PASS Chrome, no console errors or unhandled exceptions')
  }finally{if(errors.length) console.error(errors);await browser.close()}
}
export async function ready(page){
  await page.waitForSelector('nav [data-add]:enabled')
  await page.evaluate(async()=>{
    // The existing dev server may version modules after HMR. Inspect the exact
    // instance already loaded by bootstrap instead of initializing it again.
    const main=performance.getEntriesByType('resource').find(r=>new URL(r.name).pathname==='/src/main.js')
    window.app=await import(main?.name??'/src/main.js')
  })
  if(await page.isVisible('#skipIntro')) await page.click('#skipIntro')
  assert.equal(await page.isVisible('#problem'),false)
}
