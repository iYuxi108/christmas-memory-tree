import assert from 'node:assert/strict'
import {live} from './live.mjs'
import {openFilm,cancel,encode,frame,pose,restored} from './film-fixture.mjs'

for(const n of [3,6])await live(async p=>{
  await openFilm(p,n)
  const click=id=>p.click('#'+id)
  await p.click('#moviePanel .close')
  await p.selectOption('#storyTransition','dust')
  await click('storyExport')
  await p.waitForSelector('#movieRender:enabled')
  const before=await pose(p)
  await p.evaluate(()=>{
    window.alive=new Set()
    const create=window.createImageBitmap.bind(window),close=ImageBitmap.prototype.close
    ImageBitmap.prototype.close=function(){alive.delete(this);return close.call(this)}
    window.createImageBitmap=async(...args)=>{const bitmap=await create(...args);alive.add(bitmap);return bitmap}
  })
  const released=async()=>{
    await restored(p,before)
    assert.equal(await p.evaluate(()=>alive.size),0)
  }
  await cancel(p);await released()
  for(const tall of [false,true]){
    const ribbon=n===6
    await p.selectOption('#movieStyle',ribbon?'ribbon':'story')
    await p.selectOption('#movieLayout',tall?'tall':'wide')
    await p.waitForSelector('#movieRender:enabled')
    for(const t of ['2','15','28.8']){
      await p.selectOption('#movieTime',t)
      await click('movieSample');await p.waitForSelector('#movieStill:visible');await released()
    }
    const boundary=ribbon?4+19/n:30/n
    const verify=await p.evaluate(async({tall,ribbon,boundary})=>{
      const api=await import('/src/export/StoryVideo.js')
      const s=app.scene
      const draw=async(transition,delta)=>{
        const c=document.createElement('canvas')
        await api.movie({plan:app.story.plan,uploader:app.uploader,wish:app.wish.art,signal:new AbortController().signal,
          portrait:tall,ribbon,transition,previewFrame:Math.round((boundary+delta)*30),previewCanvas:c})
        return c.getContext('2d').getImageData(tall?78:41,tall?499:68,tall?380:376,tall?383:364).data
      }
      const diff=(a,b)=>a.reduce((sum,v,i)=>sum+(Math.abs(v-b[i])>35?1:0),0)
      s.adaptive.level=2;s.resize()
      const mid=diff(await draw('fade',.27),await draw('dust',.27))
      const end=diff(await draw('cut',.77),await draw('dust',.77))
      const start=diff(await draw('cut',-.6),await draw('dust',-.6))
      s.adaptive.level=0;s.resize()
      const low=diff(await draw('fade',.27),await draw('dust',.27))
      s.adaptive.level=2;s.resize()
      return {mid,end,start,low}
    },{tall,ribbon,boundary})
    console.log('Preview pixel delta vs control',n,tall,verify)
    assert.ok(verify.mid>1000&&verify.start===0&&verify.end===0&&verify.low===0)
    await encode(p,tall)
    const frames=[]
    for(const dt of [-.71,.14,.29,.46,.78]){
      const t=Number((boundary+dt).toFixed(3))
      const d=await frame(p,t,'178-'+n+'-'+Number(tall))
      frames.push([t,d.print.luma])
      assert.ok(d.print.luma>34&&d.tree.luma>22)
    }
    console.log('Decoded t, mean print luma, 900 frames',n,tall,frames)
    await released()
  }
  await p.emulateMedia({reducedMotion:'reduce'})
  await p.waitForFunction(()=>app.scene.wish.reduced.matches)
  const fallback=await p.evaluate(async n=>{
    const api=await import('/src/export/StoryVideo.js')
    const draw=async transition=>{
      const c=document.createElement('canvas')
      await api.movie({plan:app.story.plan,uploader:app.uploader,signal:new AbortController().signal,transition,
        previewFrame:Math.round((30/n+.3)*30),previewCanvas:c})
      return c.getContext('2d').getImageData(0,0,960,540).data
    }
    const a=await draw('fade'),b=await draw('dust')
    let affected=0,background=0,max=0
    for(let i=0;i<a.length;i+=4){
      const x=i/4%960,y=Math.floor(i/3840)
      const d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]))
      if(x>23&&x<432&&y>53&&y<447){max=Math.max(max,d);if(d>2)affected++}
      else if(d)background++
    }
    return {affected,background,max}
  },n)
  console.log('Reduced motion vs fade inside print and in background',fallback)
  assert.equal(fallback.affected,0)
  await p.click('#moviePanel .close')
  await p.waitForFunction(()=>!moviePreview.hasAttribute('src')&&!movieFile.hasAttribute('href'))
  await released()
  console.log('PASS original and ribbon targets, 3/6, clear holds, dissolve/rebuild, low/reduced fade, abort and re-encode, no leaked bitmaps',n)
})
