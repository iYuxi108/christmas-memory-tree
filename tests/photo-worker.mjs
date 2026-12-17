import assert from 'node:assert/strict'
import {live,ready,demo} from './live.mjs'
const count=(p,n)=>p.waitForFunction(n=>!app.uploader.busy && app.uploader.photos.length===n,n)
await live(async p=>{
  const check=await p.evaluate(async()=>{
    const {pixels,prepareOrdered,thumbnail}=await import('/src/components/Thumbnails.js')
    const files=await Promise.all([[840,490],[490,840]].map(async([w,h],i)=>{
      const c=document.createElement('canvas');c.width=w;c.height=h
      const ctx=c.getContext('2d')
      ctx.fillStyle='blue';ctx.fillRect(0,0,w,h)
      ctx.fillStyle='red';ctx.fillRect((w-490)/2,(h-490)/2,490,490)
      return new File([await new Promise(r=>c.toBlob(r))],i+'.png',{type:'image/png'})
    }))
    const rows=[]
    await prepareOrdered(files,new AbortController().signal,async({file,thumb})=>{
      const read=async blob=>{
        const b=await createImageBitmap(blob)
        const c=new OffscreenCanvas(448,448),ctx=c.getContext('2d')
        ctx.drawImage(b,0,0);b.close()
        return [b.width||ctx.canvas.width,ctx.getImageData(12,12,1,1).data[0]]
      }
      rows.push([file.name,await pixels(file),await read(thumb),await read(await thumbnail(file))])
    })
    return {rows,events:jobEvents}
  })
  console.log('ordered crops',check)
  assert.deepEqual(check.rows.map(x=>x[0]),['0.png','1.png'])
  assert.ok(check.rows.every(x=>x[1]===840*490 && x[2][0]===448 && x[2][1]>240 && x[3][1]>240))
  assert.equal(check.events[0],'1.png')
  await p.setInputFiles('#files',[demo(1),demo(2),demo(3)])
  await count(p,3)
  await p.reload()
  await ready(p)
  await count(p,3)
  assert.deepEqual(await p.evaluate(()=>app.uploader.photos.map(x=>x.name)),['04.webp','03.webp','02.webp'])
  const large=await p.evaluate(async()=>{
    const {prepareOrdered}=await import('/src/components/Thumbnails.js')
    const canvas=document.createElement('canvas');canvas.width=7000;canvas.height=5100
    const blob=await new Promise(resolve=>canvas.toBlob(resolve))
    canvas.width=canvas.height=1
    const file=new File([blob],'large.png',{type:'image/png'})
    const cancel=new AbortController()
    let written=0
    window.active=window.peak=0
    setTimeout(()=>cancel.abort(),45)
    try{await prepareOrdered([file,file],cancel.signal,()=>written++)}catch(e){if(e.name!=='AbortError')throw e}
    return [written,window.peak]
  })
  assert.deepEqual(large,[0,1])
  await p.setInputFiles('#files',Array.from({length:20},(_,i)=>demo(i)))
  await p.waitForSelector('#cancelImport:not([hidden])')
  await p.click('#cancelImport')
  await p.waitForFunction(()=>!app.uploader.busy)
  const current=await p.evaluate(()=>app.uploader.photos.length)
  assert.ok(current>=3 && current<23)
  await p.evaluate(()=>{window.Worker=undefined})
  await p.setInputFiles('#files',[{name:'bad.png',mimeType:'image/png',buffer:Buffer.from('bad')},
    {name:'good.webp',mimeType:'image/webp',buffer:await (await import('node:fs/promises')).readFile(demo(3))}])
  await count(p,current+1)
  assert.ok((await p.textContent('#toast')).includes('失败 1'))
  console.log('PASS reverse completion, reload, 35.7 MP cancellation, retained',current,'corrupt image and workerless retry')
},{},async p=>p.addInitScript(()=>{
  Object.defineProperty(navigator,'hardwareConcurrency',{value:8})
  Object.defineProperty(navigator,'deviceMemory',{value:8})
  window.jobEvents=[]
  window.active=window.peak=0
  const Real=Worker
  window.Worker=class {
    constructor(...args){
      this.real=new Real(...args)
      this.real.onmessage=e=>setTimeout(()=>{
        window.active--
        jobEvents.push(this.name)
        this.onmessage(e)
      },this.name==='0.png'?250:120)
    }
    postMessage(file){this.name=file.name;window.peak=Math.max(window.peak,++window.active);this.real.postMessage(file)}
    terminate(){this.real.terminate()}
  }
}))
