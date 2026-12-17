const clamp=x=>Math.max(0,Math.min(1,x))
const ease=x=>{const v=clamp(x);return v*v*(3-2*v)}

// Absolute time, not a running velocity: sampling out of order gives the same pose.
// The large print is the focus. Do not whip the camera between arbitrary photo slots.
export function ribbonCue(at,plan,portrait,still){
  const count=plan.length
  const slot=clamp((at-4)/19)*count
  const index=Math.min(count-1,Math.floor(slot)),u=slot-index
  const intro=ease(at/4),outro=ease((at-23)/4.6)
  const orbit=(index+ease((u-.12)/.62))/count
  // Stay in the frontal arc: the physical crown is thin when seen edge-on.
  const span=portrait?1.16:1.32
  const angle=(orbit-.5)*span
  const camera=still?{angle:0,pitch:.08,zoom:1.02}:{
    angle:angle+.26*(1-intro)-.5*outro,
    pitch:.15-.085*orbit+.018*outro,
    zoom:1.14-.145*intro+.105*outro
  }
  return {index,u:still?.5:u,camera,writing:at<23?0:still?1:clamp((at-23)/1.65),
    finale:at-28,phase:clamp(at/30),still}
}

// Canvas overlay behind both the greeting and the print. 720 square design units.
export function fireworks(ctx,x,y,seconds,still,modest){
  if(seconds<0)return
  ctx.save()
  ctx.translate(x,y)
  ctx.globalCompositeOperation='lighter'
  ctx.lineCap='round'
  const count=modest?12:26
  for(const [cx,cy,delay,radius] of [[130,226,0,89],[588,282,.36,96],[540,190,1,56]]){
    const t=seconds-delay
    if(t<0||(modest&&delay===1))continue
    if(still){
      ctx.globalAlpha=.65*ease(t/.7)
      ctx.fillStyle='#ffdd89'
      ctx.fillRect(cx-1,cy-9,2,18);ctx.fillRect(cx-9,cy-1,18,2)
      continue
    }
    const f=clamp(t/1.26)
    if(f>=1)continue
    const d=radius*(1-(1-f)**3)
    const glow=ease(f*8)*(1-f*f)
    // No per-spark shadow filter: hundreds of blurred canvas passes stall GPU readback.
    for(let i=0;i<count;i++){
      const a=i*Math.PI*2/count+delay+.063*Math.sin(i*53)
      const r=d*(.80+.18*Math.cos(i*15.12))
      const dx=r*Math.sin(a),dy=r*Math.cos(a)
      ctx.strokeStyle=i%3?'#ffc260':'#fff4d0'
      ctx.globalAlpha=glow*.82
      ctx.lineWidth=2.1
      const tail=.60+.36*f
      ctx.beginPath()
      ctx.moveTo(cx+dx*tail,cy+dy*tail+29*f*f)
      ctx.lineTo(cx+dx,cy+dy+29*f*f)
      ctx.stroke()
      // Hot seed and a broken, falling dust trail.
      if(!modest){
        ctx.globalAlpha=glow*.14
        ctx.fillStyle='#ffb33e'
        ctx.fillRect(cx+dx-3.7,cy+dy+29*f*f-3.7,7.4,7.4)
      }
      ctx.globalAlpha=glow
      ctx.fillStyle='#fff6be'
      ctx.fillRect(cx+dx-1.7,cy+dy+29*f*f-1.7,3.4,3.4)
      if(!modest)for(let k=0;k<4;k++){
        const lag=.34+.12*k+.08*Math.cos(k*7+i)
        ctx.globalAlpha=glow*(.55+.42*Math.sin(i*12+k+15*t))
        ctx.fillRect(cx+lag*dx,cy+lag*dy+29*f*f+4*k,1.75,1.75)
      }
    }
  }
  ctx.restore()
}
