// Only DateTimeOriginal (Exif IFD 0x9003). No GPS, DateTime or file-time fallback.
export function validDate(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value.startsWith('0000'))return false
  const date=new Date(value+'T00:00:00Z')
  return Number.isFinite(date.valueOf())&&date.toISOString().slice(0,10)===value
}
export function chronological(items,lookup=item=>item){
  const key=item=>lookup(item)?.taken||'~'
  return [...items].sort((a,b)=>key(a)<key(b)?-1:key(a)>key(b)?1:0)
}
const same=(b,offset,s)=>[...s].every((c,i)=>b[offset+i]===c.charCodeAt(0))
function original(bytes){
  if(same(bytes,0,'Exif\0\0'))bytes=bytes.subarray(6)
  const little=same(bytes,0,'II')
  if(!little&&!same(bytes,0,'MM'))return null
  const tiff=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  const u16=i=>tiff.getUint16(i,little),u32=i=>tiff.getUint32(i,little)
  if(u16(2)!==42)return null
  function offset(dir,tag,type,count){
    if(!dir)return null
    const n=u16(dir)
    if(n>1024||dir+2+12*n>bytes.length)return null
    for(let j=0;j<n;j++){
      const i=dir+2+12*j
      if(u16(i)===tag&&u16(i+2)===type&&u32(i+4)===count)return u32(i+8)
    }
    return null
  }
  const pos=offset(offset(u32(4),0x8769,4,1),0x9003,2,20)
  if(!pos||pos+20>bytes.length||bytes[pos+19])return null
  const text=String.fromCharCode(...bytes.subarray(pos,pos+19))
  if(!/^\d{4}:\d{2}:\d{2} ([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(text))return null
  const date=text.slice(0,10).replaceAll(':','-')
  return validDate(date)?date:null
}

export async function captureDate(file){
  try{
    const data=await file.slice(0,512*1024).arrayBuffer()
    const b=new Uint8Array(data),view=new DataView(data)
    if(view.getUint16(0)===0xffd8){
      for(let i=2;i+4<=b.length;){
        if(b[i]!==255||b[i+1]===218||b[i+1]===217)break
        const length=view.getUint16(i+2)
        if(length<2||i+2+length>b.length)break
        if(b[i+1]===225&&same(b,i+4,'Exif\0\0'))return original(b.subarray(i+4,i+2+length))
        i+=2+length
      }
    }
    const png=same(b,0,'\x89PNG\r\n\x1a\n')
    if(png||same(b,0,'RIFF')&&same(b,8,'WEBP')){
      for(let i=png?8:12;i+8<=b.length;){
        const length=view.getUint32(i+(png?0:4),!png)
        const next=i+8+length
        if(next>b.length)break
        if(same(b,i+(png?4:0),png?'eXIf':'EXIF'))return original(b.subarray(i+8,next))
        i=next+(png?4:length%2)
      }
    }
  }catch{ /* A truncated or malformed metadata block is not an import failure. */ }
  return null
}
