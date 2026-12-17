import {$,clamp} from '../utils/helpers.js'
import {inkArt,maxLines,maxPoints} from '../scene/Handwriting.js'
export function inkPad(){
  const canvas=$('#inkPad'),ctx=canvas.getContext('2d')
  let lines=[],pen=null,raf=0,points=0
  function render(t=1){
    ctx.clearRect(0,0,canvas.width,canvas.height)
    if(lines.length)inkArt(lines,canvas.width,canvas.height,{}).draw(ctx,canvas.width/2,canvas.height/2,t)
    $('#inkUndo').disabled=$('#inkPlay').disabled=!lines.length
    $('#inkHint').textContent=points>=maxPoints||lines.length>=maxLines?'已达笔迹上限，请撤销或清空。':lines.length+' 笔 · 仅保存在本机'
  }
  function reset(source=[]){
    cancelAnimationFrame(raf)
    pen=null
    lines=source.map(line=>line.slice())
    points=lines.reduce((n,line)=>n+line.length,0)
    render()
  }
  function add(e){
    if(pen!==e.pointerId||points>=maxPoints)return
    const rect=canvas.getBoundingClientRect()
    const u=clamp(((e.clientX-rect.left)/rect.width-.5)/.94+.5,0,1)
    const v=clamp(((e.clientY-rect.top)/rect.height-.5)/.84+.5,0,1)
    const line=lines.at(-1),last=line.at(-1)
    if(last&&Math.hypot(5*(last[0]-u),last[1]-v)<.012)return
    line.push([u,v]);points++;render()
  }
  canvas.onpointerdown=e=>{
    if(pen!==null||e.button!==0||points>=maxPoints||lines.length>=maxLines)return
    cancelAnimationFrame(raf)
    pen=e.pointerId
    canvas.setPointerCapture(pen)
    lines.push([]);add(e)
  }
  canvas.onpointermove=add
  canvas.onpointerup=e=>{add(e);if(pen===e.pointerId)pen=null}
  canvas.onlostpointercapture=canvas.onpointercancel=e=>{if(pen===e.pointerId)pen=null}
  $('#inkUndo').onclick=()=>reset(lines.slice(0,-1))
  $('#inkClear').onclick=()=>reset()
  $('#inkPlay').onclick=()=>{
    cancelAnimationFrame(raf)
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return render()
    const start=performance.now()
    const loop=now=>{const t=(now-start)/1650;render(t);if(t<1)raf=requestAnimationFrame(loop)}
    raf=requestAnimationFrame(loop)
  }
  return {reset,stop:()=>cancelAnimationFrame(raf),get lines(){return lines}}
}
