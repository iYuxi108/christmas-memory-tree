// A short window at the start of an incoming slide. No extra story time.
export const transitionSeconds=.56
export const effectiveMode=(mode,modest,still)=>mode==='dust'&&!modest&&!still?'dust':
  mode==='dust'||mode==='fade'?'fade':'cut'
const flecks=Array.from({length:104},(_,i)=>{
  const side=i%4,t=(Math.floor(i/4)+.5+.44*Math.sin(31*i))/26
  const x=side===0?0:side===2?1:t,y=side===1?0:side===3?1:t
  const nx=side===0?-1:side===2?1:0,ny=side===1?-1:side===3?1:0
  return {x,y,nx,ny,size:.009+.017*((i*31%37)/37),seed:(i*17%41)/41,angle:i*2.4}
})

// Reuse the two decoded images. The edge fragments have the actual source
// colors, with a few gold flecks; the middle never goes black.
export function blendPrint(ctx,previous,next,x,y,w,mode,elapsed){
  if(!previous||mode==='cut'||elapsed>=transitionSeconds){
    ctx.drawImage(next,x,y,w,w)
    return
  }
  const t=Math.max(0,elapsed/transitionSeconds),f=t*t*(3-2*t)
  ctx.save()
  ctx.translate(x,y)
  ctx.drawImage(previous,0,0,w,w)
  ctx.globalAlpha=f
  ctx.drawImage(next,0,0,w,w)
  if(mode==='dust'&&t>0){
    const image=t<.5?previous:next
    for(const p of flecks){
      const wave=Math.max(0,Math.min(1,(t-.21*p.seed)/.79))
      const swell=Math.sin(Math.PI*wave)
      if(swell<.02)continue
      const d=w*p.size,r=w*swell*(.049+.083*p.seed)
      const u=p.x*(w-d),v=p.y*(w-d)
      const dx=u+r*(p.nx*.48+Math.sin(p.angle+t*4)*.6)
      const dy=v+r*(p.ny*.48+Math.cos(p.angle+t*4)*.45-.26)
      ctx.globalAlpha=swell*.96
      ctx.fillStyle='#fff6e5'
      if(p.seed>.27)ctx.fillRect(u,v,d,d)
      const src=image.width/w
      ctx.drawImage(image,src*u,src*v,src*d,src*d,dx,dy,d*.79,d*.79)
      ctx.fillStyle=p.seed>.4?'#ffcc64':'#fff8dc'
      const size=Math.max(1,d*.44),xg=dx+.5*d,yg=dy-.66*d
      ctx.fillRect(xg,yg,size,size)
      if(p.seed>.84){
        ctx.globalAlpha=swell*.88
        ctx.fillRect(xg-size,yg+size*.38,size*3,size*.25)
        ctx.fillRect(xg+size*.38,yg-size,size*.25,size*3)
      }
    }
  }
  ctx.restore()
}
