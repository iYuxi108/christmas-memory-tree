import {MathUtils,Vector3} from 'three'
import {STAR_RADIUS} from './sceneConfig.js'
import {lettering} from './WishLettering.js'
import {$,clamp} from '../utils/helpers.js'

// Scale the view around its bottom edge. The toolbar stays clear, and the
// orbit, zoom target and hit testing are exactly as before after the wish.
export function crownSpace(camera,fraction){
  if(!fraction&&camera.zoom===1&&!camera.view?.enabled)return
  camera.zoom=1-fraction
  if(fraction)camera.setViewOffset(camera.aspect,1,0,-fraction*.5,camera.aspect,1)
  else camera.clearViewOffset()
}

export class CrownCaption{
  text=$('#wishCaption')
  canvas=$('#wishGlow')
  point=new Vector3()
  constructor(scene){this.scene=scene}

  clear(){
    if(!this.layout)return
    crownSpace(this.scene.camera,0)
    this.text.textContent=''
    this.canvas.hidden=true
    this.canvas.width=this.canvas.height=0
    this.layout=null
  }

  prepare(message,still){
    const {camera,tree,renderer,profile,adaptive}=this.scene
    const {clientWidth:w,clientHeight:h}=renderer.domElement
    const modest=profile.modest||adaptive.level===0
    const header=$('.greeting').getBoundingClientRect()
    const tools=$('#tools').getBoundingClientRect()
    const centered=2*Math.min(w/2-header.right,tools.left-w/2)-24
    const belowControls=centered<Math.min(400,.58*w)
    const width=Math.max(90,(belowControls?w-12:centered)-50)
    const size=clamp(Math.min(w*.084,h*.06),20,54)
    const art=lettering(message,Math.min(880,width),size,{modest,still})
    camera.updateMatrixWorld()
    const p=this.point.copy(tree.star.position).applyMatrix4(camera.matrixWorldInverse)
    const starTop=h*.5*(1-(p.y+STAR_RADIUS)/(-p.z*Math.tan(camera.fov*Math.PI/360)))
    const safe=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top-inset'))||0
    const top=belowControls?Math.max(header.bottom,tools.bottom)+10:Math.max(safe+6,h*.018)
    const gap=clamp(h*.027,8,32)
    const y=Math.max(top+art.height/2,starTop-art.height/2-gap)
    const reserve=clamp((y+art.height/2+gap-starTop)/(h-starTop),0,.42)
    const ratio=Math.min(devicePixelRatio||1,modest?1.25:2)
    const cw=Math.min(w,art.width+144),ch=Math.min(h,Math.ceil(y+art.height/2+106))
    this.canvas.width=Math.ceil(cw*ratio)
    this.canvas.height=Math.ceil(ch*ratio)
    this.canvas.style.width=cw+'px'
    this.canvas.style.height=ch+'px'
    this.canvas.hidden=false
    this.text.style.top=y+'px'
    this.text.style.width=art.width+'px'
    this.text.style.height=art.height+'px'
    const ctx=this.canvas.getContext('2d')
    ctx.setTransform(ratio,0,0,ratio,0,0)
    return {message,art,ctx,cw,ch,y,reserve,drawn:false}
  }

  pose(t,message,still){
    if(!t||!message){this.clear();return}
    if(!this.layout||this.invalid||message!==this.layout.message){
      this.invalid=false
      this.layout=this.prepare(message,still)
    }
    const {art,ctx,cw,ch,y,reserve}=this.layout
    const {smoothstep}=MathUtils
    const shift=still?1:smoothstep(t,.27,1.25)*(1-smoothstep(t,5.10,5.4))
    crownSpace(this.scene.camera,reserve*shift)
    const visible=still||(t>=1.13&&t<5.23)
    const announce=(still||t>=2.1&&visible)?(message?.active?'手写祝福':message):''
    if(this.text.textContent!==announce)this.text.textContent=announce
    this.canvas.style.opacity=visible?String(still?1:1-smoothstep(t,4.91,5.23)):'0'
    if(!visible||this.layout.drawn)return
    const mix=still?1:clamp((t-1.13)/1.34,0,1)
    ctx.clearRect(0,0,cw,ch)
    art.draw(ctx,cw/2,y,mix)
    this.layout.drawn=mix===1
  }
}
