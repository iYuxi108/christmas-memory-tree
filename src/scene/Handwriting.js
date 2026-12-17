import {clamp} from '../utils/helpers.js'
export const maxLines=80,maxPoints=2048
export function validInk(strokes){
  let count=0
  return Array.isArray(strokes)&&strokes.length>0&&strokes.length<=maxLines&&strokes.every(line=>
    Array.isArray(line)&&line.length&&(count+=line.length)<=maxPoints&&line.every(point=>
      Array.isArray(point)&&point.length===2&&point.every(v=>Number.isFinite(v)&&v>=0&&v<=1)))
}

// Build one cumulative arc-length clock. Drawing to a frame never consumes the input.
export function inkArt(strokes,maxWidth,size,{modest=false,still=false}={}){
  const width=Math.min(maxWidth,size*16),height=width/5
  let total=0
  const lines=strokes.map(line=>{
    let previous
    return line.map(([u,v])=>{
      const x=(u-.5)*width*.94,y=(v-.5)*height*.84
      total+=previous?Math.hypot(x-previous.x,y-previous.y):height*.16
      return previous={x,y,d:total}
    })
  })
  function draw(ctx,x,y,progress){
    const t=still?1:clamp(progress,0,1)
    const now=t*total,pen=Math.max(1.6,height*.055)
    let head
    ctx.save()
    ctx.translate(x,y)
    ctx.lineCap=ctx.lineJoin='round'
    ctx.lineWidth=pen
    ctx.strokeStyle='#ffe6a8'
    ctx.shadowColor='#ffad39'
    ctx.shadowBlur=modest?2:Math.min(11,pen*1.5)
    ctx.beginPath()
    for(const line of lines){
      const first=line[0]
      if(first.d>now)break
      ctx.moveTo(first.x,first.y)
      ctx.lineTo(first.x+.01,first.y)
      head=first
      for(let i=1;i<line.length;i++){
        const p=line[i],a=line[i-1]
        if(p.d<=now)head=p
        else{
          const k=(now-a.d)/(p.d-a.d)
          head={x:a.x+k*(p.x-a.x),y:a.y+k*(p.y-a.y)}
        }
        ctx.lineTo(head.x,head.y)
        if(p.d>now)break
      }
    }
    ctx.stroke()
    ctx.shadowBlur=0
    if(head&&t<1){
      const count=modest?14:42
      for(let i=0;i<count;i++){
        const phase=(i*.619+t*5)%1
        const r=phase*height*(.16+.18*Math.sin(i*8)**2),a=2.4*i+t*5
        ctx.globalAlpha=(1-phase)*Math.min(1,(1-t)*12)
        ctx.fillStyle=i%3?'#ffc553':'#fff6dc'
        const d=pen*(.22+.4*(1-phase))
        ctx.fillRect(head.x+Math.cos(a)*r,head.y+Math.sin(a)*r-phase*height*.14,d,d)
      }
    }
    ctx.restore()
  }
  return {width,height,size,draw,particles:still?0:modest?14:42}
}
