import { MathUtils, Vector3 } from 'three'
import { TREE_HEIGHT, STAR_RADIUS } from './sceneConfig.js'
import { CrownCaption } from './CrownCaption.js'
import { nextPattern, samplePattern } from './WishPatterns.js'

const duration=5.4
const { smoothstep }=MathUtils

// Move the original tree vertices in view space. The camera can start at
// any azimuth or pitch, including a view directly along the star's edge.
export const wishShader=`
  if(wishTime>0.){
    float level=clamp(position.y/${TREE_HEIGHT},0.,1.);
    float u=wishTarget.w;
    float delay=.16+.60*level+.22*seed;
    float fly=smoothstep(delay,1.56+.56*u+.22*seed,wishTime);
    float back=smoothstep(3.22+.26*u+.18*seed,4.97-.64*level+.06*seed,wishTime);
    float shape=fly-back;
    float spread=4.*shape*(1.-shape);
    float beat=1.+.013*pow(.5+.5*cos(5.6*wishTime),4.);
    vec3 center=modelViewMatrix[3].xyz+4.66*normalize(modelViewMatrix[1].xyz);
    vec3 goal=center+wishTarget.xyz*beat;
    float a=params.y*4.1+shape*3.6+back*4.;
    vec3 arc=vec3(cos(a),sin(a),sin(params.y*1.7))*(.72+2.6*seed);
    vec3 current=mix(p.xyz,goal,shape);
    p.xyz=current+spread*(arc+flow(current,wishTime,seed));
    float sweep=pow(.5+.5*cos(12.56637*u-6.*wishTime),9.);
    light=mix(light,wishColor*min(light.r,4.3)*(.6+.32*seed),shape);
    opacity*=mix(1.,.30+.21*sweep,shape)*(1.-.57*spread);
  }`

// One shared clock for the particles and the solid parts of the tree.
// No camera fly-through: the pattern is formed in the current camera's frame.
export class StarWish {
  active=false
  previous=-1
  samples=[]
  center=new Vector3()
  reduced=matchMedia('(prefers-reduced-motion: reduce)')

  constructor(scene){
    this.scene=scene
    this.caption=new CrownCaption(scene)
    this.message=''
  }

  hit(event){
    const {camera,tree,uniforms,renderer,lost}=this.scene
    if(this.active || this.scene.nebula?.active || lost || uniforms.remaining.value>0) return false
    const rect=renderer.domElement.getBoundingClientRect()
    const p=this.center.copy(tree.star.position).applyMatrix4(camera.matrixWorldInverse)
    const radius=STAR_RADIUS*rect.height*camera.projectionMatrix.elements[5]/(-2*p.z)
    p.applyMatrix4(camera.projectionMatrix)
    const x=rect.left+rect.width*(1+p.x)/2
    const y=rect.top+rect.height*(1-p.y)/2
    // Keep the edge-on star tappable without enlarging the visible geometry.
    return Math.hypot(event.clientX-x,event.clientY-y)<=Math.max(event.pointerType==='touch'?22:10,radius)
  }

  // Lazily build each shape once. Only the two existing GPU buffers change.
  setPattern(index){
    const {wishTarget,wishColor}=this.scene.tree.particles.geometry.attributes
    const count=this.scene.tree.particles.geometry.drawRange.count
    const n=Math.min(count,wishTarget.count)
    const key=index+':'+n
    const sample=this.samples[key]??=samplePattern(index,n)
    wishTarget.array.set(sample.positions)
    wishColor.array.set(sample.colors)
    wishTarget.needsUpdate=wishColor.needsUpdate=true
    this.previous=index
  }

  start(){
    if(this.active) return
    this.setPattern(nextPattern(this.previous))
    this.active=true
    this.elapsed=0
    this.still=this.reduced.matches
    this.scene.photos.hover=null
  }

  update(dt){
    if(!this.active) return
    this.elapsed+=dt
    if(this.still){
      if(this.elapsed>=1.6) this.finish(true)
      else this.pose(2.7)
    }else if(this.elapsed>=duration || this.reduced.matches) this.finish(this.elapsed>=duration)
    else this.pose(this.elapsed)
  }

  finish(completed=false){
    if(!this.active) return
    this.pose(0)
    this.active=false
    if(completed)this.onReveal?.()
  }

  pose(t){
    const {tree,decor,photos,uniforms,controls}=this.scene
    this.caption.pose(t,this.message,this.still)
    // With a message, gather the constellation back a little earlier. Hold the
    // intact tree, star and lettering together before the 5.4 s clock ends.
    if(this.message && !this.still && t>3.22) t=Math.min(duration,3.22+(t-3.22)*1.85)
    const intact=1-smoothstep(t,.18,1.11)+smoothstep(t,3.91,5.04)
    const star=1-smoothstep(t,.32,.73)+smoothstep(t,4.54,4.99)
    const flash=smoothstep(t,0,.2)*(1-smoothstep(t,.2,.65))
    tree.star.scale.setScalar(star)
    uniforms.starGlow.value=star*(1+3*flash)
    uniforms.wishTime.value=t
    uniforms.dissolve.value=1-intact
    tree.foliage.reveal(intact)
    tree.ribbon.reveal(intact)
    decor.revealBaubles(TREE_HEIGHT*(1-intact))
    // At steep elevations the far gifts project across the bottom of the pattern.
    decor.revealGifts(1-smoothstep(controls.pitch,.08,.22)*(1-intact))
    photos.visibility=1-smoothstep(t,0,.36)+smoothstep(t,4.93,duration)
  }
}
