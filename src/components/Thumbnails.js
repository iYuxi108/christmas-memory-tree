import { readImage,squareCrop } from '../utils/helpers.js'
const MAX_BYTES=20*1024*1024
const formats=['image/jpeg','image/png','image/webp']

const blobFromCanvas=canvas=>new Promise((resolve,reject)=>{
  canvas.toBlob(blob=>blob ? resolve(blob) : reject(new Error('无法生成缩略图')),'image/jpeg',.92)
})

export async function validate(file) {
  if(file.size>MAX_BYTES) throw new Error('每张照片不能超过 20 MB')
  if(!formats.includes(file.type) && (file.type || !/\.(jpe?g|webp|png)$/i.test(file.name)))
    throw new Error('仅支持 JPG、JPEG、PNG 和 WebP')
  const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer())
  const tag=String.fromCharCode(...bytes)
  if(!(bytes[0]===255 && bytes[1]===216 && bytes[2]===255) &&
     !tag.startsWith('\x89PNG\r\n\x1a\n') && !(tag.startsWith('RIFF') && tag.endsWith('WEBP')))
    throw new Error('照片格式不符或文件已损坏')
}

export async function thumbnail(file) {
  const img=await readImage(file)
  if(img.width*img.height>50000000) throw new Error('照片超过 5000 万像素，请先缩小')
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=448
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#f8eddd'
  ctx.fillRect(0,0,448,448)
  squareCrop(ctx,img,0,0,448)
  return blobFromCanvas(canvas)
}

// Bound the decoded memory, not just the compressed file size. If a header
// is inconclusive, leave the decoder alone in the pool.
export async function pixels(file){
  const bytes=new Uint8Array(await file.slice(0,65536).arrayBuffer())
  const d=new DataView(bytes.buffer)
  if(bytes.length<31) return Infinity
  const four=i=>String.fromCharCode(...bytes.slice(i,i+4))
  if(four(1)==='PNG\r')return d.getUint32(16)*d.getUint32(20)
  if(four(0)==='RIFF'){
    if(four(12)==='VP8X')return ((d.getUint32(24,true)&0xffffff)+1)*((d.getUint32(27,true)&0xffffff)+1)
    if(four(12)==='VP8 ')return (d.getUint16(26,true)&16383)*(d.getUint16(28,true)&16383)
    if(four(12)==='VP8L'){
      const word=d.getUint32(21,true)
      return ((word&16383)+1)*(((word>>>14)&16383)+1)
    }
  }
  if(bytes[0]===255&&bytes[1]===216){
    for(let i=2;i+9<bytes.length && bytes[i]===255;){
      const tag=bytes[i+1]
      if(tag>=192 && tag<=207 && ![196,200,204].includes(tag))
        return d.getUint16(i+5)*d.getUint16(i+7)
      const size=d.getUint16(i+2)
      if(size<2) break
      i+=size+2
    }
  }
  return Infinity
}

function makeSlot(){
  let worker
  function close(){worker?.terminate();worker=null}
  function resize(file,signal){
    return new Promise((resolve,reject)=>{
      const finish=(err,value)=>{
        signal.removeEventListener('abort',cancel)
        if(err) reject(err);else resolve(value)
      }
      const cancel=()=>{close();finish(signal.reason)}
      try{
        worker??=new Worker(new URL('../workers/photo-thumbnail.js',import.meta.url),{type:'module'})
        worker.onerror=e=>{e.preventDefault();close();finish(null,null)}
        worker.onmessage=({data})=>finish(data.error?new Error(data.error):null,data.thumb)
        signal.addEventListener('abort',cancel,{once:true})
        worker.postMessage(file)
      }catch{close();finish(null,null)}
    })
  }
  return {close,resize}
}

// One wave is at most two files; commit in selection order, independently
// of completion order. Errors do not poison the next file or the next batch.
export async function prepareOrdered(files,signal,commit,progress=()=>{}){
  const slots=[makeSlot(),makeSlot()]
  let threaded=typeof Worker==='function' && typeof OffscreenCanvas==='function'
  const modest=matchMedia('(pointer:coarse)').matches || innerWidth<720 ||
    (navigator.deviceMemory||8)<=4 || (navigator.hardwareConcurrency||8)<=4
  try{
    for(let i=0;i<files.length;){
      signal.throwIfAborted()
      const pair=files.slice(i,i+(!modest && threaded?2:1))
      const checks=[]
      for(const file of pair){
        try{
          await validate(file)
          const size=await pixels(file)
          if(size>50000000 && Number.isFinite(size))throw new Error('照片超过 5000 万像素，请先缩小')
          if(size>=35000000 && checks.length) break
          checks.push({file})
          if(size>=35000000) break
        }catch(error){checks.push({file,error})}
      }
      progress(i,files.length,files[i].name)
      const prepared=await Promise.all(checks.map(async(row,k)=>{
        if(row.error||!threaded||signal.aborted) return row
        try{
          row.thumb=await slots[k].resize(row.file,signal)
          if(!row.thumb) threaded=false
        }catch(e){row.error=e}
        return row
      }))
      for(const row of prepared){
        signal.throwIfAborted()
        progress(i,files.length,row.file.name)
        if(!row.error && !row.thumb)try{row.thumb=await thumbnail(row.file)}catch(e){row.error=e}
        signal.throwIfAborted()
        await commit(row)
        i++
      }
    }
  }finally{for(const slot of slots)slot.close()}
}
