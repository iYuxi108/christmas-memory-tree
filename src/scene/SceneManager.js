import * as T from 'three'
import { deviceProfile } from '../utils/device.js'
import { disposeTree } from '../utils/helpers.js'
import { CameraControls } from './CameraControls.js'
import { SnowSystem } from './SnowSystem.js'
import { ChristmasTree } from './ChristmasTree.js'
import { PhotoSystem } from './PhotoSystem.js'
import { addLighting, winterSky } from './Lighting.js'
import { decorations } from './Decorations.js'
import { Bloom } from './Bloom.js'
import { StarWish } from './StarWish.js'

export class SceneManager {
  scene=new T.Scene()
  camera=new T.PerspectiveCamera(31,1,.1,180)
  photos=new PhotoSystem()
  uniforms={
    time:{value:0},height:{value:1},remaining:{value:0},
    wishTime:{value:0},dissolve:{value:0},starGlow:{value:1}
  }
  profile=deviceProfile()
  abort=new AbortController()
  last=0
  slowFrames=0
  quality=1

  constructor(canvas,onPhoto,onFailure) {
    const context=canvas.getContext('webgl2',{alpha:false,antialias:false,powerPreference:'high-performance'})
    if(!context) throw new Error('WebGL 2 不可用')
    this.renderer=new T.WebGLRenderer({canvas,context,alpha:false})
    this.bloom=new Bloom(this.renderer,this.profile.modest)
    this.sky=winterSky(this.scene,this.uniforms,this.profile.modest)
    addLighting(this.scene,this.uniforms)
    this.tree=new ChristmasTree(this.uniforms,this.profile)
    this.decor=decorations()
    this.scene.add(this.tree,this.decor,this.photos,new SnowSystem(this.uniforms,this.profile))
    this.wish=new StarWish(this)
    this.controls=new CameraControls(canvas,this.photos,this.camera,onPhoto,this.wish)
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
    const canvas=this.renderer.domElement
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w || !h) return
    const {dpr,pixels}=this.profile
    const scale=Math.min(devicePixelRatio,dpr,Math.sqrt(pixels/(w*h)))*this.quality
    const width=Math.max(1,Math.round(w*scale)), height=Math.max(1,Math.round(h*scale))
    this.renderer.setSize(width,height,false)
    this.bloom.resize(width,height,this.quality<.85)
    this.uniforms.height.value=height
    this.camera.aspect=this.sky.aspect.value=w/h
    this.camera.updateProjectionMatrix()
    this.controls.resize(this.camera,w,h,document.querySelector('footer nav').getBoundingClientRect().top)
  }
  resume=()=>{
    cancelAnimationFrame(this.frame)
    this.last=0
    if(!document.hidden && !this.lost) this.frame=requestAnimationFrame(this.animate)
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
    this.tree.update(t)
    // Keep camera damping bounded but count the full visible time for both sequences.
    // resume() clears last so background time is never included.
    this.intro?.update(elapsed)
    this.wish.update(elapsed)
    this.photos.update(t,controls.angle,controls.pitch,dt)
    this.bloom.render(this.scene,this.camera)
    if(this.quality>.63 && t>1.5){
      this.slowFrames=Math.max(0,this.slowFrames+(elapsed>.042 ? 1:-2))
      if(this.slowFrames>45){
        this.slowFrames=0
        this.quality*=.79
        this.resize()
      }
    }
    this.frame=requestAnimationFrame(this.animate)
  }
  reset(){
    this.wish.finish()
    this.controls.reset()
  }
  dispose(){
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
