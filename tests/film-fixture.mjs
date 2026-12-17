import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {demo} from './live.mjs'

export const out='.test-output/upgrade/'
export async function openFilm(p,n,editWish=true){
  p.setDefaultTimeout(25000)
  await p.setInputFiles('#files',Array.from({length:n},(_,i)=>demo(i)))
  await p.waitForFunction(n=>!app.uploader.busy&&app.uploader.photos.length===n,n)
  await p.click('#library');await p.click('#studioOpen')
  if(editWish){
    await p.click('#wishes')
    await p.fill('#wishText','愿每一颗星都照亮你和我共同走过的每一个美好冬日')
    await p.click('#wishSave')
  }
  await p.click('#storyOpen')
  for(let i=0;i<n;i++)await p.locator('#storyGrid button').nth(i).click()
  for(let i=0;i<n;i++)await p.locator('#storyShots input').nth(i).fill('第 '+(i+1)+' 站 · 平安夜')
  await p.click('#storyExport')
  await p.waitForSelector('#movieRender:enabled')
  assert.equal(await p.inputValue('#movieStyle'),'story')
}
export const pose=p=>p.evaluate(()=>app.scene.controls.bookmark())
export async function restored(p,before){
  const after=await pose(p)
  assert.deepEqual(after.target,before.target)
  for(const key of ['pitch','angle','zoom'])assert.ok(Math.abs(after[key]-before[key])<1e-8,'restored '+key)
}
export async function cancel(p){
  await p.click('#movieRender')
  await p.waitForFunction(()=>movieProgress.value>=8)
  await p.click('#moviePause')
  await p.waitForTimeout(240)
  const at=await p.locator('#movieProgress').evaluate(el=>el.value)
  await p.waitForTimeout(240)
  assert.equal(await p.locator('#movieProgress').evaluate(el=>el.value),at)
  await p.click('#moviePause')
  await p.waitForFunction(x=>movieProgress.value>x,at)
  await p.click('#moviePause');await p.click('#movieStop')
  await p.waitForSelector('#movieRender:enabled')
  assert.match(await p.textContent('#movieStatus'),/已取消/)
  assert.ok(await p.evaluate(()=>!app.scene.capture))
}
export async function encode(p,tall){
  await p.selectOption('#movieLayout',tall?'tall':'wide')
  await p.waitForSelector('#movieRender:enabled')
  await p.click('#movieRender')
  await p.waitForFunction(()=>!movieRender.disabled,null,{timeout:320000})
  assert.match(await p.textContent('#movieStatus'),/已生成/)
  await p.waitForFunction(()=>moviePreview.readyState>=1)
  assert.deepEqual(await p.evaluate(()=>[moviePreview.videoWidth,moviePreview.videoHeight,Math.round(moviePreview.duration),movieProgress.value,!!app.scene.capture]),
      tall?[1080,1920,30,900,false]:[1920,1080,30,900,false])
}
export async function frame(p,t,stem){
  const result=await p.evaluate(async t=>{
    const v=document.querySelector('#moviePreview')
    await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error('frame timeout '+t)),7000)
      function check(now,meta){
        if(Math.abs(meta.mediaTime-t)<.055){clearTimeout(timeout);resolve()}
        else v.requestVideoFrameCallback(check)
      }
      v.requestVideoFrameCallback(check);v.currentTime=t
    })
    const tall=v.videoHeight>v.videoWidth
    const c=document.createElement('canvas')
    c.width=v.videoWidth/2;c.height=v.videoHeight/2
    const g=c.getContext('2d')
    g.drawImage(v,0,0,c.width,c.height)
    const stats=(x,y,w,h)=>{
      const pixels=g.getImageData(x,y,w,h).data
      let warm=0,luma=0
      for(let i=0;i<pixels.length;i+=4){
        if(pixels[i]>183&&pixels[i+1]>135&&pixels[i+2]>55)warm++
        luma+=pixels[i]+pixels[i+1]+pixels[i+2]
      }
      return {warm,luma:Math.round(10*luma/(w*h*3))/10}
    }
    const x=tall?0:420,y=tall?33:0
    return {jpeg:c.toDataURL('image/jpeg',.92),star:stats(x+219,y+16,102,128),top:stats(x+44,y+7,452,60),tree:stats(x+132,y+126,272,316),
      print:tall?stats(130,545,280,275):stats(69,83,320,348),sky:stats(x+28,y+101,143,120)}
  },t)
  const {jpeg,...data}=result
  await writeFile(out+stem+'-'+t+'.jpg',Buffer.from(jpeg.split(',')[1],'base64'))
  return data
}
