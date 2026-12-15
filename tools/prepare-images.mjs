// One-time asset packing. Only the WebP files are required on the build server.
import { chromium } from 'playwright-core'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const source=process.argv[2] || 'docs/original-images'
const out='src/images'
await mkdir(join(out,'examples'),{recursive:true})
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'})
try {
  const page=await browser.newPage()
  for(const name of ['memories','winter','greeting']){
    const png=await readFile(join(source,name+'.png'))
    const files=await page.evaluate(async ({name,src})=>{
      const img=new Image()
      img.src=src
      await img.decode()
      const canvas=document.createElement('canvas')
      const ctx=canvas.getContext('2d')
      const result={}
      function encode(file,x,y,w,h,width,quality){
        canvas.width=width
        canvas.height=Math.round(width*h/w)
        ctx.imageSmoothingQuality='high'
        ctx.drawImage(img,x,y,w,h,0,0,canvas.width,canvas.height)
        const data=canvas.toDataURL('image/webp',quality)
        if(!data.startsWith('data:image/webp;')) throw new Error('WebP encoder unavailable')
        result[file+'.webp']=data.split(',')[1]
      }
      if(name==='memories'){
        const size=Math.floor(img.width/3)
        if(img.height!==img.width) throw new Error('Expected a square 3 by 3 grid')
        for(let i=0;i<9;i++){
          // Preserve the original two-pixel inset and full-size viewer crop.
          encode('examples/0'+(i+1),i%3*size+2,Math.floor(i/3)*size+2,size-4,size-4,size-4,.87)
        }
      }else{
        const title=name==='greeting'
        encode(name,0,0,img.width,img.height,title?900:img.width,title ? .92 : .88)
      }
      return result
    },{name,src:'data:image/png;base64,'+png.toString('base64')})
    for(const [file,encoded] of Object.entries(files)){
      const bytes=Buffer.from(encoded,'base64')
      await writeFile(join(out,file),bytes)
      console.log(file,bytes.length)
    }
  }
}finally{await browser.close()}
