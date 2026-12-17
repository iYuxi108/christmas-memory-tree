import {inkArt} from './Handwriting.js'
import {letters} from '../components/WishEditor.js'
import {clamp,random} from '../utils/helpers.js'

// One raster and one particle target field per message/layout. No font download,
// DOM character splitting, or second animation clock. The film uses the same art.
const font='"Segoe Script","Kaiti SC","STKaiti","KaiTi","DFKai-SB","Songti SC","SimSun","Noto Serif CJK SC","Microsoft YaHei",serif'
function style(ctx,size){
  ctx.font='600 '+size+'px '+font
  ctx.letterSpacing=(size*.055)+'px'
  ctx.textAlign='center'
  ctx.textBaseline='middle'
}

function layout(ctx,text,width,size){
  style(ctx,size)
  const measure=line=>ctx.measureText(line).width
  const glyphs=letters(text)
  let lines=[text]
  if(measure(text)>width*1.08 && glyphs.length>1){
    // Prefer natural word and punctuation boundaries, keeping the lines balanced.
    let best=Infinity
    for(let i=1;i<glyphs.length;i++){
      const before=glyphs.slice(0,i).join('').trimEnd(),after=glyphs.slice(i).join('').trimStart()
      if(!before||!after)continue
      const a=measure(before),b=measure(after)
      const penalty=/^[，。！？、,!?：；）]/.test(after)?size*3:
        /[a-z]$/i.test(glyphs[i-1])&&/^[a-z]/i.test(glyphs[i])?size:0
      const clause=/[，。！？、,!?：；）]$/.test(before)
      const score=Math.max(a,b)+.25*Math.abs(a-b)+penalty-(clause?3.5*size:0)
      if(score<best){best=score;lines=[before,after]}
    }
  }
  size=Math.max(1,Math.floor(size*Math.min(1,width/Math.max(1,...lines.map(measure)))))
  style(ctx,size)
  const advance=Math.ceil(size*1.3)
  return {lines,size,advance,width:Math.ceil(Math.max(...lines.map(measure))),height:lines.length*advance}
}

function sample(ctx,ratio,w,h,cap){
  // A seeded reservoir samples the actual glyph strokes, even for mixed scripts.
  const alpha=ctx.getImageData(0,0,w,h).data
  const particles=[],rand=random(12025)
  let n=0
  for(let i=3;i<alpha.length;i+=4){
    if(alpha[i]<110)continue
    const k=++n<=cap?n-1:Math.floor(rand()*n)
    if(k>=cap)continue
    const pixel=(i-3)/4
    particles[k]=[(pixel%w-w/2)/ratio,(Math.floor(pixel/w)-h/2)/ratio]
  }
  return particles.map(([x,y])=>({x,y,delay:.22*rand()+.08*x*ratio/w,
    arc:(rand()-.5)*76,phase:rand()*6.283,seed:rand()}))
}

function flare(ctx,x,y,r){
  ctx.beginPath()
  ctx.moveTo(x,y-r)
  ctx.quadraticCurveTo(x,y,x+r*.74,y)
  ctx.quadraticCurveTo(x,y,x,y+r)
  ctx.quadraticCurveTo(x,y,x-r*.74,y)
  ctx.quadraticCurveTo(x,y,x,y-r)
  ctx.fill()
}

export function lettering(text,width,size,{still=false,modest=false}={}){
  if(text?.lines&&text.active)return inkArt(text.lines,width,size,{still,modest})
  const ink=document.createElement('canvas'),ratio=2
  const g=ink.getContext('2d',{willReadFrequently:!still})
  const box=layout(g,text,width,size)
  const w=box.width+32,h=box.height+24
  ink.width=ratio*w;ink.height=ratio*h
  g.scale(ratio,ratio)
  style(g,box.size)
  const paint=()=>box.lines.forEach((line,i)=>{
    const y=(h+(2*i+1-box.lines.length)*box.advance)/2
    g.fillText(line,w/2,y)
  })
  paint()
  let dust=[]
  if(!still){
    try{dust=sample(g,ratio,ink.width,ink.height,modest?650:2400)}
    catch{ /* Canvas privacy protection: keep the clean text layer. */ }
  }
  g.clearRect(0,0,w,h)
  const gold=g.createLinearGradient(0,10,0,h-10)
  gold.addColorStop(0,'#fffdf1')
  gold.addColorStop(.45,'#ffedba')
  gold.addColorStop(1,'#ffbd61')
  g.fillStyle=gold
  g.shadowColor='#060c1e'
  g.shadowBlur=8
  g.shadowOffsetY=2
  paint()
  g.shadowColor='#ffb54c88'
  g.shadowBlur=15
  g.shadowOffsetY=0
  paint()
  const spread=Math.min(90,box.size*2.2)
  function draw(ctx,x,y,progress){
    const t=still?1:clamp(progress,0,1)
    const fade=t<.61?0:Math.min(1,(t-.61)/.26)
    ctx.save()
    ctx.translate(x,y)
    // Star dust rises from the crown, curves out and falls into each letter.
    if(t>0&&t<1){
      for(const p of dust){
        const u=clamp((t-p.delay)/.72,0,1)
        if(u===0)continue
        const ease=1-(1-u)**3
        const arc=Math.sin(Math.PI*u)
        const dx=p.x*ease+p.arc*arc
        const dy=p.y*ease+(1-ease)*(box.height/2+spread*(.3+p.seed*.7))-
          arc*(8+12*Math.cos(p.phase+u*3))
        ctx.globalAlpha=Math.min(1,8*u)*(1-fade*.96)*(.44+p.seed*.56)
        ctx.fillStyle=p.seed<.32?'#ffb84c':'#fff3c7'
        const r=(modest?1.55:1.05)+p.seed*.72
        if(p.seed>.982)flare(ctx,dx,dy,2+r*arc*2)
        else ctx.fillRect(dx,dy,r,r)
      }
    }
    if(fade>0){
      ctx.globalAlpha=fade
      ctx.drawImage(ink,-w/2,-h/2,w,h)
      ctx.fillStyle='#ffe6a8'
      for(const dir of [-1,1]){
        flare(ctx,dir*(box.width/2+14),0,Math.min(7,box.size*.2))
        flare(ctx,dir*(box.width/2+21),-5,2)
      }
    }
    ctx.restore()
  }
  return {...box,draw,particles:dust.length}
}
