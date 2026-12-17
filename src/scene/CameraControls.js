import { MathUtils } from 'three'
import { STAR_Y, STAR_RADIUS } from './sceneConfig.js'
import { clamp, TAU } from '../utils/helpers.js'

// The star fits in a sphere. The base includes the outer corners of the gifts
// at every yaw, so turning the tree does not pump the camera in and out.
const BASE_RADIUS=5.4
const REST_DISTANCE=1.08

export class CameraControls {
  angle=0
  pitch=.078
  zoom=1
  target={angle:0,pitch:.078,zoom:1}
  pointers=new Map()
  abort=new AbortController()

  constructor(canvas,photos,camera,onPhoto,wish) {
    const opts={signal:this.abort.signal}
    // A fast canvas swipe can suppress the next toolbar click on touch screens.
    // Consume the native swipe here. Pointer events still drive orbit and pinch.
    canvas.addEventListener('touchmove',e=>{
      if(e.cancelable) e.preventDefault()
    },{...opts,passive:false})
    const pick=e=>photos.pick(e.clientX,e.clientY,camera,canvas)
    const pinch=()=>{
      const [a,b]=this.pointers.values()
      return Math.hypot(a.x-b.x,a.y-b.y)
    }
    canvas.addEventListener('pointerdown',e=>{
      if(e.button!==0 || wish.active) return
      canvas.setPointerCapture(e.pointerId)
      const space=this.space?.()
      const orbit=space?.active?space:null
      if(orbit&&!orbit.canNavigate)return
      this.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,orbit})
      if(orbit){
        if(this.pointers.size===1)orbit.navigation.begin(e.timeStamp)
        else{orbit.navigation.end(e.timeStamp,true);this.distance=pinch()}
        canvas.style.cursor='grabbing'
        return
      }
      this.dragged=this.pointers.size>1
      this.starDown=!this.dragged && e.isPrimary && wish.hit(e)
      this.pressTime=e.timeStamp
      this.startX=e.clientX
      this.startY=e.clientY
      photos.hover=null
      if(this.dragged) this.distance=pinch()
    },opts)
    canvas.addEventListener('pointermove',e=>{
      const p=this.pointers.get(e.pointerId)
      if(!p) {
        if(!wish.active && e.pointerType==='mouse' && !this.pointers.size) {
          photos.hover=pick(e)
          canvas.style.cursor=photos.hover || wish.hit(e) ? 'pointer' : 'grab'
        }
        return
      }
      const dx=e.clientX-p.x,dy=e.clientY-p.y
      p.x=e.clientX
      p.y=e.clientY
      if(p.orbit){
        if(!p.orbit.canNavigate)return
        const nav=p.orbit.navigation
        if(this.pointers.size>1){
          const dist=pinch()
          nav.zoom(dist/Math.max(1,this.distance))
          this.distance=dist
        }else{
          if(!nav.dragging)nav.begin(e.timeStamp)
          nav.move(dx,dy,canvas.clientWidth,canvas.clientHeight,e.timeStamp,wish.reduced.matches)
        }
        return
      }
      if(this.pointers.size>1){
        const dist=pinch()
        this.setZoom(this.target.zoom*this.distance/Math.max(dist,1))
        this.distance=dist
        this.dragged=true
      }else if(this.dragged || Math.hypot(p.x-this.startX,p.y-this.startY)>5){
        this.dragged=true
        canvas.style.cursor='grabbing'
        this.target.angle-=dx*4/Math.min(canvas.clientWidth,canvas.clientHeight)
        this.target.pitch=clamp(this.target.pitch+dy*.003,.008,.41)
      }
    },opts)
    canvas.addEventListener('pointerup',e=>{
      const p=this.pointers.get(e.pointerId)
      if(!this.pointers.delete(e.pointerId)) return
      if(p.orbit){
        if(!this.pointers.size)p.orbit.navigation.end(e.timeStamp)
        canvas.style.cursor='grab'
        return
      }
      canvas.style.cursor='grab'
      if(this.dragged || this.pointers.size || Math.hypot(e.clientX-this.startX,e.clientY-this.startY)>5) return
      const card=pick(e)
      if(card) onPhoto(card.userData.item,()=>photos.origin(card,camera,canvas))
      else if(this.starDown && e.timeStamp-this.pressTime<600 && wish.hit(e)) wish.start()
    },opts)
    const cancel=e=>{
      const p=this.pointers.get(e.pointerId)
      p?.orbit?.navigation.end(e.timeStamp,true)
      if(this.pointers.delete(e.pointerId)) {
        this.dragged=true
        canvas.style.cursor='grab'
      }
    }
    canvas.addEventListener('pointercancel',cancel,opts)
    canvas.addEventListener('lostpointercapture',cancel,opts)
    canvas.addEventListener('pointerleave',()=>{photos.hover=null},opts)
    canvas.addEventListener('wheel',e=>{
      e.preventDefault()
      if(wish.active) return
      const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?innerHeight:1)
      const orbit=this.space?.()
      if(orbit?.active){
        if(orbit.canNavigate)orbit.navigation.zoom(Math.exp(clamp(-delta*.001,-.33,.33)))
      }else this.setZoom(this.target.zoom*Math.exp(clamp(delta*.001,-.42,.42)))
    },{...opts,passive:false})
  }

  resize(camera,width,height,toolbarTop){
    const tan=Math.tan(MathUtils.degToRad(camera.fov/2))
    const gap=Math.min(10,height*.02)
    // Inverse slopes of the usable frustum, excluding the toolbar.
    this.top=1/(tan*.964)
    this.bottom=1/(tan*Math.max(.1,2*(toolbarTop-gap)/height-1))
    this.side=height/(tan*Math.max(1,width-2*gap))
    this.restHeight=MathUtils.lerp(4.02,3.39,MathUtils.smoothstep(camera.aspect,.55,.92))
  }
  bookmark(){
    return {angle:this.angle,pitch:this.pitch,zoom:this.zoom,target:{...this.target}}
  }
  cue({angle,pitch,zoom},immediate=false){
    const delta=angle-this.angle
    this.target={angle:this.angle+Math.atan2(Math.sin(delta),Math.cos(delta)),pitch,zoom}
    if(immediate)Object.assign(this,this.target)
  }
  restore(view){
    Object.assign(this,view)
    this.target={...view.target}
    this.pointers.clear()
  }
  setZoom(z){ this.target.zoom=clamp(z,1/REST_DISTANCE,1.35) }
  reset(){
    this.target.angle=Math.round(this.angle/TAU)*TAU
    this.target.pitch=.078
    this.target.zoom=1
  }
  update(camera,dt){
    for(const key of ['angle','pitch','zoom'])
      this[key]=MathUtils.damp(this[key],this.target[key],9,dt)
    const c=Math.cos(this.pitch), s=Math.sin(this.pitch)
    // At aim height h, both limits must hold:
    // distance >= star - up*h and distance >= base + down*h.
    const up=c*this.top+s, down=c*this.bottom-s
    const star=STAR_Y*up+STAR_RADIUS*Math.hypot(1,this.top)
    const base=BASE_RADIUS*(c+s*this.bottom)
    const fitHeight=(star-base)/(up+down)
    const vertical=star-up*fitHeight
    const horizontal=BASE_RADIUS*Math.hypot(this.side,c)+(1.6-fitHeight)*s
    const d=Math.max(vertical,horizontal)*REST_DISTANCE*this.zoom
    const h=clamp(this.restHeight,fitHeight,(d-base)/down)
    const r=c*d
    camera.position.set(r*Math.sin(this.angle),h+d*s,r*Math.cos(this.angle))
    camera.lookAt(0,h,0)
  }
  dispose(){this.abort.abort()}
}
