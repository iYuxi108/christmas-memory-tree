import * as T from 'three'
import { deviceProfile, RenderQuality, levels } from '../utils/device.js'
import { disposeTree } from '../utils/helpers.js'
import { CameraControls } from './CameraControls.js'
import { Density } from './Density.js'
import { SnowSystem } from './SnowSystem.js'
import { ChristmasTree } from './ChristmasTree.js'
import { PhotoSystem } from './PhotoSystem.js'
import { addLighting, winterSky } from './Lighting.js'
import { decorations } from './Decorations.js'
import { Bloom } from './Bloom.js'
import { crownSpace } from './CrownCaption.js'
import { StarWish } from './StarWish.js'

export class SceneManager {
  scene=new T.Scene()
  camera=new T.PerspectiveCamera(31,1,.1,180)
  photos=new PhotoSystem()
  uniforms={
    time:{value:0},height:{value:1},remaining:{value:0},flowStrength:{value:1},
    nebula:{value:new T.Vector2()},nebulaJourney:{value:new T.Vector3()},wishTime:{value:0},dissolve:{value:0},starGlow:{value:1},starBeat:{value:0},musicPulse:{value:0}
  }
  profile=deviceProfile()
  abort=new AbortController()
  last=0
  adaptive=new RenderQuality()
  set quality(scale){
    this.adaptive.level=levels.reduce((best,k,i)=>Math.abs(k-scale)<Math.abs(levels[best]-scale)?i:best,0)
  }
  get quality(){return levels[this.adaptive.level]}

  constructor(canvas,onPhoto,onFailure) {
    const context=canvas.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance'})
    if(!context) throw new Error('WebGL 2 不可用')
    this.renderer=new T.WebGLRenderer({canvas,context,alpha:false})
    const tier=new URLSearchParams(location.search).get('benchmark')
    if(['high','low'].includes(tier)){
      this.benchmark=tier
      this.adaptive.level=tier==='high'?2:0
      this.renderer.info.autoReset=false
    }
    this.bloom=new Bloom(this.renderer,this.profile.modest)
    this.sky=winterSky(this.scene,this.uniforms,this.profile.modest)
    this.worldDecor=addLighting(this.scene,this.uniforms)
    this.tree=new ChristmasTree(this.uniforms,this.profile)
    this.decor=decorations()
    this.snow=new SnowSystem(this.uniforms,this.profile)
    this.scene.add(this.tree,this.decor,this.photos,this.photos.threads,this.snow)
    this.density=[
      new Density(this.tree.particles,.63,.85),
      new Density(this.tree.ribbon.children.find(o=>o.isPoints),.75,.9),
      new Density(this.snow,.38,.66)
    ]
    for(const d of this.density) d.update(this.adaptive.level,0,false,true)
    this.wish=new StarWish(this)
    this.controls=new CameraControls(canvas,this.photos,this.camera,onPhoto,this.wish)
    this.controls.space=()=>this.nebula
    const opts={signal:this.abort.signal}
    window.addEventListener('resize',this.resize,opts)
    if(window.ResizeObserver){
      this.layoutObserver=new ResizeObserver(this.resize)
      this.layoutObserver.observe(canvas)
      this.layoutObserver.observe(document.querySelector('footer'))
    }
    document.addEventListener('visibilitychange',this.resume,opts)
    canvas.addEventListener('webglcontextlost',e=>{
      e.preventDefault()
      this.lost=true
      this.resume()
      onFailure('图形上下文中断，正在等待浏览器恢复…')
    },opts)
    canvas.addEventListener('webglcontextrestored',()=>{
      this.lost=false
      this.resize()
      onFailure('')
      this.resume()
    },opts)
    this.resize()
    this.resume()
  }

  resize=()=>{
    if(this.capture)return
    this.adaptive.pause(1500)
    const canvas=this.renderer.domElement
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w || !h) return
    const {dpr,pixels}=this.profile
    const scale=Math.min(devicePixelRatio,dpr,Math.sqrt(pixels/(w*h)))*this.quality
    const width=Math.max(1,Math.round(w*scale)), height=Math.max(1,Math.round(h*scale))
    this.renderer.setSize(width,height,false)
    this.bloom.resize(width,height,this.adaptive.level)
    this.decor.setQuality?.(this.adaptive.level)
    this.uniforms.flowStrength.value=this.adaptive.level===0?.55:1
    this.uniforms.height.value=height
    this.camera.aspect=this.sky.aspect.value=w/h
    this.wish.caption.invalid=true
    this.camera.updateProjectionMatrix()
    this.controls.resize(this.camera,w,h,document.querySelector('footer nav').getBoundingClientRect().top)
  }
  resume=()=>{
    cancelAnimationFrame(this.frame)
    this.adaptive.pause()
    this.last=0
    if(document.hidden){this.sampleMusic?.(0);this.uniforms.starBeat.value=this.uniforms.musicPulse.value=0}
    if(!this.capture&&!document.hidden && !this.lost) this.frame=requestAnimationFrame(this.animate)
  }
  animate=()=>{
    // The first RAF timestamp may predate module loading and shader setup.
    const now=performance.now()
    const elapsed=this.last ? (now-this.last)/1000 : .016
    const dt=Math.min(.09,elapsed)
    this.last=now
    this.uniforms.time.value+=dt
    const t=this.uniforms.time.value
    const controls=this.controls
    controls.update(this.camera,dt)
    this.sky.shift.value=.005*Math.sin(controls.angle)
    for(const d of this.density) d.update(this.adaptive.level,dt,
      this.uniforms.remaining.value>0 || this.wish.active)
    const intensity=this.adaptive.level===0?.55:1
    this.uniforms.musicPulse.value=(this.sampleMusic?.(dt)||0)*intensity
    this.uniforms.starBeat.value=(this.sampleAccent?.()||0)*intensity
    this.tree.update(t)
    this.decor.follow(this.tree.foliage)
    // Keep camera damping bounded but count the full visible time for both sequences.
    // resume() clears last so background time is never included.
    this.intro?.update(elapsed)
    this.wish.update(elapsed)
    this.photos.update(t,controls.angle,controls.pitch,dt,this.tree.foliage)
    this.nebula?.update(dt,t)
    if(this.benchmark) this.renderer.info.reset()
    this.bloom.render(this.scene,this.camera)
    if(this.benchmark){
      this.renderer.domElement.dataset.calls=this.renderer.info.render.calls
      this.renderer.domElement.dataset.points=this.renderer.info.render.points
    }else{
      const level=this.adaptive.level
      if(this.adaptive.sample(elapsed*1000,this.uniforms.remaining.value>0 || this.wish.active)!==level){
        this.resize()
        this.adaptive.pause(3000)
      }
    }
    this.frame=requestAnimationFrame(this.animate)
  }
  beginCapture(size=1080,headroom=0){
    if(this.capture||this.lost)throw new Error('场景暂不可用。')
    this.intro?.skip()
    this.wish.finish()
    this.capture={time:this.uniforms.time.value,view:this.controls.bookmark(),pulse:this.uniforms.musicPulse.value,beat:this.uniforms.starBeat.value}
    this.photos.hover=null
    this.resume()
    // Use a square virtual camera independent of phone orientation or DPR.
    this.renderer.setSize(size,size,false)
    this.bloom.resize(size,size,this.adaptive.level)
    this.camera.aspect=this.sky.aspect.value=1
    crownSpace(this.camera,headroom)
    this.uniforms.height.value=size
    this.camera.updateProjectionMatrix()
    this.controls.resize(this.camera,size,size,size*.968)
  }
  renderAt(seconds,cue,paint){
    if(!this.capture||this.lost)throw new Error('场景已中断。')
    this.uniforms.time.value=seconds
    const intensity=this.adaptive.level===0?.55:1
    this.uniforms.musicPulse.value=(cue.pulse||0)*intensity
    this.uniforms.starBeat.value=(cue.beat||0)*intensity
    this.controls.cue(cue,true)
    this.controls.update(this.camera,0)
    this.sky.shift.value=.005*Math.sin(this.controls.angle)
    this.tree.update(seconds)
    this.decor.follow(this.tree.foliage)
    this.photos.update(seconds,this.controls.angle,this.controls.pitch,1/30,this.tree.foliage)
    this.bloom.render(this.scene,this.camera)
    // A non-preserved WebGL buffer must be copied during this same JS turn.
    paint(this.renderer.domElement)
  }
  endCapture(){
    if(!this.capture)return
    this.controls.restore(this.capture.view)
    this.uniforms.time.value=this.capture.time
    this.uniforms.starBeat.value=this.capture.beat
    this.uniforms.musicPulse.value=this.capture.pulse
    this.capture=null
    crownSpace(this.camera,0)
    this.resize()
    this.controls.update(this.camera,0)
    this.resume()
  }
  reset(){
    this.wish.finish()
    this.controls.reset()
  }
  dispose(){
    this.wish.finish()
    this.intro?.dispose()
    this.layoutObserver?.disconnect()
    cancelAnimationFrame(this.frame)
    this.abort.abort()
    this.controls.dispose()
    this.photos.dispose()
    disposeTree(this.scene)
    this.bloom.dispose()
    this.renderer.dispose()
  }
}
