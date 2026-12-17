self.onmessage=async({data:file})=>{
  if(typeof OffscreenCanvas==='undefined'||typeof createImageBitmap!=='function'){
    self.postMessage({unsupported:true})
    return
  }
  let image
  try{
    image=await createImageBitmap(file)
    if(image.width*image.height>50000000) throw new Error('照片超过 5000 万像素，请先缩小')
    const size=Math.min(image.width,image.height)
    const canvas=new OffscreenCanvas(448,448),ctx=canvas.getContext('2d')
    ctx.fillStyle='#f8eddd'
    ctx.fillRect(0,0,448,448)
    ctx.drawImage(image,(image.width-size)/2,(image.height-size)/2,size,size,0,0,448,448)
    const thumb=await canvas.convertToBlob({type:'image/jpeg',quality:.92})
    self.postMessage({thumb})
  }catch(e){
    // Some browsers expose a partial OffscreenCanvas implementation.
    if(e.name==='NotSupportedError'||e.name==='TypeError') self.postMessage({unsupported:true})
    else self.postMessage({error:e.message.includes('5000')?e.message:'图片无法读取，请检查文件是否损坏'})
  }finally{image?.close()}
}
