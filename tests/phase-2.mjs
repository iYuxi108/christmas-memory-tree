import assert from 'node:assert/strict'
import {mkdir,readFile} from 'node:fs/promises'
import {chromium} from 'playwright-core'

const url=process.env.TEST_URL || 'http://localhost:5173/'
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome',
  args:['--enable-unsafe-swiftshader']})
const page=await browser.newPage({viewport:{width:1366,height:768}})
page.setDefaultTimeout(18000)
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(m.type()==='error') errors.push(m.text())})
page.on('request',r=>{
  const target=new URL(r.url())
  if(!['data:','blob:'].includes(target.protocol) &&
    (r.method()!=='GET' || target.origin!==new URL(url).origin)) errors.push(r.url())
})
const click=selector=>page.locator(selector).first().click()
async function ready(n){
  await page.waitForFunction(n=>document.querySelector('#count').textContent===String(n)
    && !document.querySelector('nav [data-add]').disabled,n)
}
async function resources(){
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>
    requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))))
  return page.evaluate(()=>window.live)
}
async function records(count,unique){
  const state=await page.evaluate(async()=>{
    const read=req=>new Promise((resolve,reject)=>{
      req.onsuccess=()=>resolve(req.result)
      req.onerror=()=>reject(req.error)
    })
    const db=await read(indexedDB.open('ChristmasTreeLocal'))
    const tx=db.transaction(['photos','originals','thumbnails'])
    const [rows,keys,thumbs]=await Promise.all(['photos','originals','thumbnails'].map((name,i)=>
      read(i ? tx.objectStore(name).getAllKeys() : tx.objectStore(name).getAll())))
    db.close()
    return {rows,keys,thumbs,version:db.version}
  })
  assert.equal(state.version,2)
  assert.equal(state.rows.length,count)
  assert.equal(state.keys.length,unique)
  assert.deepEqual(state.keys,state.thumbs)
  assert.deepEqual([...new Set(state.rows.map(r=>r.assetId))].sort((a,b)=>a-b),state.keys)
  return state.rows
}
async function removeOne(n){
  await click('.remove')
  await click('#confirmDelete')
  await ready(n)
}
async function clear(){
  await click('#clear')
  await click('#confirmDelete')
  await ready(0)
  await click('#album .close')
  await records(0,0)
}
async function showOriginal(){
  await page.mouse.click(676,332)
  await page.waitForSelector('#viewer[open]')
  await page.waitForFunction(()=>document.querySelector('#fullImage').naturalWidth===600)
  await click('#exit')
  await page.waitForSelector('#viewer',{state:'hidden'})
}

try {
  await mkdir('.test-output',{recursive:true})
  // Seed the old schema before loading any app module, in an isolated browser context.
  const fixtures=await Promise.all([1,2,3,4,5].map(async n=>
    'data:image/webp;base64,'+(await readFile('src/images/examples/0'+n+'.webp')).toString('base64')))
  const seedURL=new URL('seed.html',url).href
  await page.route(seedURL,r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Fixtures</title><link rel="icon" href="data:,">'}))
  await page.goto(seedURL)
  const data=await page.evaluate(async sources=>{
    const c=document.createElement('canvas')
    c.width=600
    c.height=480
    const ctx=c.getContext('2d')
    const images=[]
    for(let i=0;i<5;i++){
      const image=new Image()
      image.src=sources[i]
      await image.decode()
      const size=image.naturalWidth
      ctx.drawImage(image,0,size*.1,size,size*.8,0,0,600,480)
      images.push(c.toDataURL('image/jpeg',.87).split(',')[1])
    }
    const bytes=Uint8Array.from(atob(images[0]),ch=>ch.charCodeAt(0))
    const file=new File([bytes],'old.jpg',{type:'image/jpeg'})
    await new Promise((resolve,reject)=>{
      const open=indexedDB.open('ChristmasTreeLocal',1)
      open.onupgradeneeded=()=>{
        const db=open.result
        db.createObjectStore('photos',{keyPath:'id',autoIncrement:true}).add({id:17,name:file.name,thumb:file})
        db.createObjectStore('originals').add(file,17)
        db.createObjectStore('settings').put(false,'examples')
      }
      open.onsuccess=()=>{open.result.close();resolve()}
      open.onerror=()=>reject(open.error)
    })
    return images
  },fixtures)
  const files=data.map((s,i)=>({name:'memory-'+i+'.jpg',mimeType:'image/jpeg',buffer:Buffer.from(s,'base64')}))
  // Count live objects in the real WebGL context without modifying production code.
  await page.addInitScript(()=>{
    const counts=window.live={urls:0}
    for(const kind of ['Texture','Buffer','VertexArray','Program']){
      counts[kind]=0
      const proto=WebGL2RenderingContext.prototype
      const live=new WeakSet()
      const create=proto['create'+kind],release=proto['delete'+kind]
      proto['create'+kind]=function(...args){
        const object=create.apply(this,args)
        if(object){live.add(object);counts[kind]++}
        return object
      }
      proto['delete'+kind]=function(object){
        if(live.delete(object)) counts[kind]--
        return release.call(this,object)
      }
    }
    const urls=new Set(),create=URL.createObjectURL,revoke=URL.revokeObjectURL
    URL.createObjectURL=function(blob){
      const id=create.call(URL,blob)
      urls.add(id)
      counts.urls=urls.size
      return id
    }
    URL.revokeObjectURL=function(id){
      urls.delete(id)
      counts.urls=urls.size
      return revoke.call(URL,id)
    }
  })
  await page.goto(url,{waitUntil:'networkidle'})
  await ready(1)
  await page.waitForSelector('#skipIntro',{state:'hidden',timeout:14000})
  const [legacy]=await records(1,1)
  assert.equal(legacy.id,17)
  assert.equal(legacy.uploadedAt,null)
  await showOriginal()
  const start=Date.now()
  await page.setInputFiles('#files',[files[0]])
  await ready(2)
  const rows=await records(2,1)
  assert.equal(rows[0].assetId,rows[1].assetId)
  assert.ok(rows[1].uploadedAt>=start && rows[1].uploadedAt<=Date.now()+1000)
  await page.reload({waitUntil:'networkidle'})
  await ready(2)
  assert.deepEqual(await records(2,1),rows)
  await page.waitForSelector('#skipIntro',{state:'hidden',timeout:14000})
  await click('#library')
  await removeOne(1)
  await records(1,1)
  await click('#album .close')
  await showOriginal()
  await click('#library')
  await removeOne(0)
  await records(0,0)
  await click('#album .close')
  console.log('PASS v1 upgrade, duplicate, timestamp, reload, shared original and final delete')
  const base=await resources()
  console.log('Empty tree',base)
  const pair=[1,2].map(n=>({...files[0],buffer:Buffer.concat([files[0].buffer,Buffer.from([n])])}))
  await page.setInputFiles('#files',pair)
  await ready(2)
  await records(2,2)
  await click('#library')
  await clear()
  console.log('PASS distinct files with same name and byte length')
  await click('#library')
  await click('#examples')
  await page.waitForSelector('#album',{state:'hidden'})
  await page.waitForFunction(base=>window.live.Texture===base+9,base.Texture)
  assert.equal((await resources()).urls,0)
  for(let round=1;round<=3;round++){
    await page.setInputFiles('#files',files)
    await ready(5)
    await records(5,5)
    const five=await resources()
    assert.equal(five.urls,5)
    assert.equal(five.Texture-base.Texture,5)
    if(round===1){
      await page.waitForFunction(()=>document.querySelector('#toast').textContent==='')
      await page.screenshot({path:'.test-output/phase-2-tree.jpg',quality:92})
      await showOriginal()
      await click('#library')
      await page.waitForTimeout(350)
      await page.screenshot({path:'.test-output/phase-2-album.jpg',quality:92})
      await click('#album .close')
    }
    await page.setInputFiles('#files',Array(14).fill(files[0]))
    await ready(19)
    await records(19,5)
    // The 9 front prints share one texture. Three uploads the other four
    // textures on first draw, when we turn the tree towards the back.
    const front=await resources()
    assert.equal(front.urls,5)
    assert.equal(front.Texture-base.Texture,1)
    await page.mouse.move(230,400)
    await page.mouse.down()
    await page.mouse.move(833,400,{steps:5})
    await page.mouse.up()
    await page.waitForFunction(baseline=>window.live.Texture===5+baseline,base.Texture)
    const many=await resources()
    assert.equal(many.Texture-base.Texture,5)
    await click('#library')
    await page.locator('.page').last().click()
    await page.waitForSelector('#album',{state:'hidden'})
    await page.waitForFunction(baseline=>window.live.Texture===1+baseline,base.Texture,{timeout:4000})
    const second=await resources()
    assert.equal(second.Texture-base.Texture,1)
    await click('#library')
    await removeOne(18)
    await records(18,5)
    await clear()
    const after=await resources()
    console.log('Round',round,{five,front,many,second,after})
    assert.deepEqual(after,base)
  }
  await page.reload({waitUntil:'networkidle'})
  await ready(0)
  await records(0,0)
  assert.deepEqual(errors,[])
  console.log('PASS three cycles, empty after reload, no uploads or unexpected browser errors')
} catch(error){
  console.error(errors)
  await page.screenshot({path:'.test-output/phase-2-failed.jpg',quality:90}).catch(()=>{})
  throw error
} finally {
  await browser.close()
}
