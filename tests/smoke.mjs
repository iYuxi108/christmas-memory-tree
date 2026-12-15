import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {mkdtemp, mkdir, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

const url=process.env.TEST_URL || 'http://localhost:5173/'
const profile=await mkdtemp(join(tmpdir(),'tree-check-'))
const options={channel:process.env.BROWSER_CHANNEL || 'chrome',headless:true,
  args:['--enable-unsafe-swiftshader'],viewport:{width:1366,height:768}}
const errors=[]
const uploads=[]
let browser,page
await mkdir('.test-output',{recursive:true})

async function open(mobile=false, setup) {
  browser=await chromium.launchPersistentContext(profile,{
    ...options,...(mobile ? {viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2} : {})
  })
  page=browser.pages()[0]
  await page.bringToFront()
  page.setDefaultTimeout(14000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error' && !m.text().includes('ERR_FAILED')) errors.push(m.text().slice(0,700))})
  page.on('request',r=>{
    if(!['data:','blob:'].includes(new URL(r.url()).protocol) &&
      (r.method()!=='GET'|| new URL(r.url()).origin!==new URL(url).origin)) uploads.push(r.url())
  })
  if(setup) await setup(page)
  await page.goto(url,{waitUntil:'networkidle'})
  await page.waitForSelector('#skipIntro',{state:'hidden',timeout:14000})
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))))
}
const click=selector=>page.locator(selector).click()
const shot=async name=>{
  await page.waitForTimeout(600)
  await page.screenshot({path:'.test-output/'+name+'.jpg',quality:93})
}
const count=n=>page.waitForFunction(n=>document.querySelector('#count').textContent===String(n) &&
  !document.querySelector('[data-add]').disabled,n)
const check=(value,label)=>{assert.ok(value,label); console.log('PASS',label)}
async function stores(){
  return page.evaluate(async()=>{
    const db=await new Promise((resolve,reject)=>{
      const q=indexedDB.open('ChristmasTreeLocal')
      q.onsuccess=()=>resolve(q.result)
      q.onerror=()=>reject(q.error)
    })
    const result=[]
    for(const store of ['photos','originals','thumbnails']) result.push(await new Promise(resolve=>{
      const q=db.transaction(store).objectStore(store).count()
      q.onsuccess=()=>resolve(q.result)
    }))
    db.close()
    return result
  })
}
const fixture=(name,mimeType,data)=>({name,mimeType,buffer:Buffer.from(data,'base64')})
try{
  await open()
  await count(0)
  await shot('desktop')
  check(!await page.isVisible('#problem'),'WebGL scene')
  await page.mouse.move(676,332)
  await page.waitForFunction(()=>document.querySelector('#stage').style.cursor==='pointer')
  await page.mouse.click(676,332)
  await page.waitForSelector('#viewer[open]')
  await shot('example')
  await page.keyboard.press('Escape')
  await page.waitForSelector('#viewer',{state:'hidden',timeout:1500})
  check(!await page.isVisible('#viewer'),'3D pick, enlarged example, Escape')
  await click('#library')
  await shot('empty')
  await click('#examples')
  await page.waitForSelector('#album',{state:'hidden'})
  const images=await page.evaluate(()=>{
    const c=document.createElement('canvas')
    c.width=840
    c.height=510
    const ctx=c.getContext('2d')
    ctx.fillStyle='#283975'
    ctx.fillRect(0,0,c.width,c.height)
    ctx.fillStyle='#fdc472'
    ctx.font='100px serif'
    ctx.fillText('WINTER',200,280)
    return ['image/jpeg','image/png','image/webp'].map(type=>c.toDataURL(type).split(',')[1])
  })
  const jpeg=fixture('test.jpg','image/jpeg',images[0])
  const files=[jpeg,fixture('test.jpeg','image/jpeg',images[0]),fixture('test.png','image/png',images[1]),fixture('test.webp','image/webp',images[2])]
  await page.setInputFiles('#files',files)
  await count(4)
  await page.setInputFiles('#files',[jpeg])
  await count(5)
  check(String(await stores())==='5,3,3','JPG, JPEG, PNG, WebP, duplicate and multi-select')
  await page.reload({waitUntil:'networkidle'})
  await count(5)
  console.log('PASS reload')
  await browser.close()
  await open()
  await count(5)
  check(String(await stores())==='5,3,3','browser restart persistence')
  await page.waitForTimeout(750)
  await page.mouse.move(676,332)
  await page.waitForFunction(()=>document.querySelector('#stage').style.cursor==='pointer')
  await page.mouse.click(676,332)
  await page.waitForSelector('#viewer[open]')
  await page.waitForFunction(()=>document.querySelector('#fullImage').naturalWidth===840)
  await shot('original')
  await click('#exit')
  await page.waitForSelector('#viewer',{state:'hidden',timeout:1500})
  check(!await page.isVisible('#viewer'),'original image and close button')
  await click('#library')
  await shot('album')
  await page.locator('.remove').first().click()
  await click('#confirmDelete')
  await count(4)
  check(String(await stores())==='4,3,3','single delete retains shared image data')
  await click('#clear')
  await page.keyboard.press('Escape')
  check(String(await stores())==='4,3,3','cancel clear')
  await click('#clear')
  await click('#confirmDelete')
  await count(0)
  check(String(await stores())==='0,0,0','clear removes photo rows and shared assets')
  await click('#album .close')
  await page.reload({waitUntil:'networkidle'})
  await count(0)
  check(await page.evaluate(()=>document.querySelector('#examples').textContent.includes('显示')),'empty tree persists')
  for(const [file,msg] of [
    [fixture('bad.gif','image/gif','R0lGODlh'),'仅支持'],
    [fixture('bad.jpg','image/jpeg','YWJj'),'损坏'],
    [{name:'huge.jpg',mimeType:'image/jpeg',buffer:Buffer.alloc(20*1024*1024+1)},'20 MB']
  ]){
    await page.setInputFiles('#files',file)
    await page.waitForFunction(msg=>document.querySelector('#toast').textContent.includes(msg),msg)
  }
  check(String(await stores())==='0,0,0','unsupported, corrupt and oversized images')
  await page.setInputFiles('#files',Array(19).fill(jpeg))
  await count(19)
  await click('#library')
  await page.locator('.page').last().click()
  await page.waitForSelector('#album',{state:'hidden'})
  check(String(await stores())==='19,1,1','19 images and page switch')
  await click('#library')
  await click('#clear')
  await click('#confirmDelete')
  await count(0)
  await click('#examples')
  await page.waitForSelector('#album',{state:'hidden'})
  check(await page.$eval('#audio',a=>a.paused),'no autoplay')
  await click('#music')
  await page.waitForFunction(()=>document.querySelector('#audio').currentTime>0)
  await page.locator('#volume').fill('29')
  check(await page.$eval('#audio',a=>a.volume===.29),'play and volume')
  await click('#music')
  check(await page.$eval('#audio',a=>a.paused),'pause')
  await click('#music')
  await page.waitForFunction(()=>!document.querySelector('#audio').paused)
  await click('#music')
  await page.waitForTimeout(650)
  await click('#fullscreen')
  await page.waitForTimeout(700)
  console.log('Fullscreen state',await page.evaluate(()=>[document.fullscreenEnabled,document.hasFocus(),!!document.fullscreenElement,document.querySelector('#toast').textContent]))
  await page.waitForFunction(()=>!!document.fullscreenElement)
  await click('#fullscreen')
  await page.waitForFunction(()=>!document.fullscreenElement)
  console.log('PASS resume and fullscreen')
  await page.mouse.move(300,330)
  await page.mouse.down()
  await page.mouse.move(550,400,{steps:7})
  await page.mouse.up()
  await page.mouse.wheel(0,-280)
  await shot('orbit')
  await click('#reset')
  await page.waitForTimeout(1500)
  await shot('reset')
  await browser.close()
  await open(true)
  await count(0)
  await shot('mobile')
  check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'mobile width')
  await page.touchscreen.tap(192,409)
  await page.waitForSelector('#viewer[open]')
  await page.tap('#exit')
  await page.waitForSelector('#viewer',{state:'hidden',timeout:1500})
  await page.tap('#library')
  await page.waitForSelector('#album[open]')
  await page.tap('#album .close')
  const session=await browser.newCDPSession(page)
  async function touch(type,positions){
    await session.send('Input.dispatchTouchEvent',{type,touchPoints:positions.map(([x,y],id)=>({id,x,y}))})
  }
  await touch('touchStart',[[66,450]])
  await touch('touchMove',[[176,410]])
  await touch('touchEnd',[])
  await touch('touchStart',[[110,350],[220,400]])
  await touch('touchMove',[[50,300],[270,450]])
  await touch('touchEnd',[])
  await shot('touch')
  await page.tap('#reset')
  await page.setViewportSize({width:844,height:390})
  await shot('landscape')
  check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'touch, pinch, reset and landscape width')
  await browser.close()
  await open(false,async page=>{
    await page.addInitScript(()=>{
      const get=HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext=function(type,...args){
        return type==='webgl2'?null:get.call(this,type,...args)
      }
      Object.defineProperty(window,'indexedDB',{value:null})
    })
    await page.route('**/winter.wav',route=>route.abort('failed'))
  })
  check(await page.isVisible('#problem') && await page.isDisabled('nav [data-add]'),'WebGL and IndexedDB fallback')
  await click('#music')
  await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('音乐'))
  check(await page.$eval('#audio',a=>a.paused),'music missing fallback')
  check(uploads.length===0,'no file uploads or external requests')
  assert.deepEqual(errors,[])
  console.log('PASS no unexpected browser errors')
} catch(error){
  console.error(errors)
  if(page && !page.isClosed()) await shot('failed').catch(()=>{})
  throw error
} finally{
  await browser?.close()
  await rm(profile,{recursive:true,force:true,maxRetries:3})
}
