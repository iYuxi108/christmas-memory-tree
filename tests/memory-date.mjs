import assert from 'node:assert/strict'
import {live,ready} from './live.mjs'
import {captureDate,validDate} from '../src/storage/MemoryDate.js'

function exif(value){
  const b=Buffer.alloc(64)
  b.write('II');b.writeUInt16LE(42,2);b.writeUInt32LE(8,4)
  b.writeUInt16LE(1,8);b.writeUInt16LE(0x8769,10);b.writeUInt16LE(4,12)
  b.writeUInt32LE(1,14);b.writeUInt32LE(26,18)
  b.writeUInt16LE(1,26);b.writeUInt16LE(0x9003,28);b.writeUInt16LE(2,30)
  b.writeUInt32LE(20,32);b.writeUInt32LE(44,36);b.write(value+' 12:23:45',44)
  return Buffer.concat([Buffer.from([255,225,0,72,69,120,105,102,0,0]),b])
}
const header=Buffer.from([255,216])
assert.ok(validDate('2024-02-29')&&!validDate('2025-02-29'))
assert.equal(await captureDate(new Blob([header,exif('2025:02:29')])),null)
assert.equal(await captureDate(new Blob([header,exif('2025:11:01').subarray(0,42)])),null)
assert.equal(await captureDate(new Blob([header,exif('2024:02:29')])),'2024-02-29')
let outbound=[]
await live(async p=>{
  const jpg=Buffer.from(await p.evaluate(()=>{
    const c=document.createElement('canvas');c.width=200;c.height=320
    const g=c.getContext('2d');g.fillStyle='#36607b';g.fillRect(0,0,c.width,c.height);g.fillStyle='#ffc964';g.fillRect(40,70,65,60)
    return c.toDataURL('image/jpeg').split(',')[1]
  }),'base64')
  const files=['2025:01:01',null,'2024:12:31','2024:12:31','2026:02:30'].map((value,i)=>({
    name:String(i)+'.jpg',mimeType:'image/jpeg',buffer:value?Buffer.concat([header,exif(value),jpg.subarray(2)]):jpg
  }))
  const row=()=>p.evaluate(()=>app.uploader.photos.map(photo=>[photo.name,photo.taken]))
  const grid=()=>p.locator('#grid img').evaluateAll(imgs=>imgs.map(img=>parseInt(img.alt)))
  const click=id=>p.click('#'+id)
  await p.setInputFiles('#files',files)
  await p.waitForFunction(()=>!app.uploader.busy&&app.uploader.photos.length===5)
  const initial=await row()
  assert.deepEqual(initial.map(r=>r[1]),[null,'2024-12-31','2024-12-31',null,'2025-01-01'])
  await click('library');await click('dateOrder')
  assert.deepEqual(await grid(),[3,2,0,4,1])
  await p.locator('.dateLabel').last().click()
  await p.fill('#dateValue','2023-12-14');await click('dateSave')
  await p.waitForSelector('#dateEditor',{state:'hidden'})
  assert.deepEqual(await grid(),[1,3,2,0,4])
  await p.screenshot({path:'.test-output/upgrade/175-sorted.jpg'})
  await click('dateOrder')
  assert.deepEqual(await grid(),[4,3,2,1,0])
  const saved=await row()
  await click('studioOpen');await click('storyOpen')
  for(let i=0;i<5;i++)await p.locator('#storyGrid button').nth(i).click()
  await click('storyChrono')
  const story=()=>p.evaluate(()=>app.story.shots.map(s=>s.id))
  assert.deepEqual(await story(),[2,4,3,1,5])
  await p.locator('#storyShots [aria-label="下移"]').first().click()
  assert.deepEqual(await story(),[4,2,3,1,5])
  await click('storySave')
  await p.waitForFunction(()=>document.querySelector('#storyHint').textContent.includes('保存在本机'))
  await p.reload();await ready(p)
  assert.deepEqual(await row(),saved)
  await click('library');await click('studioOpen');await click('storyOpen')
  await p.waitForSelector('#storyEditor[open]')
  assert.deepEqual(await story(),[4,2,3,1,5])

  const legacy=await p.evaluate(async()=>{
    const item=app.uploader.photos.find(x=>x.taken==='2024-12-31')
    // A prior app version stored originals without a date. Re-read only an
    // undated record, without changing the photo ID or touching its bytes.
    const before=await app.storage.ids()
    await app.storage.run('readwrite',({photos})=>{
      const request=photos.get(item.id)
      request.onsuccess=()=>{
        const row=request.result
        delete row.taken
        photos.put(row)
      }
    })
    await app.uploader.sync()
    await app.uploader.readOldDates()
    return [JSON.stringify(await app.storage.ids())===JSON.stringify(before),
      app.uploader.photos.find(x=>x.id===item.id).taken]
  })
  assert.deepEqual(legacy,[true,'2024-12-31'])
  assert.deepEqual(outbound,[])
  console.log('PASS EXIF, invalid/unknown dates, stable ties, manual dates, format-safe old rows, story reload, no outbound',saved)
},{},p=>p.on('request',r=>{if(/^https?:/.test(r.url())&&(new URL(r.url()).hostname!=='127.0.0.1'&&new URL(r.url()).hostname!=='localhost'||r.method()!=='GET'))outbound.push(r.method())}))
