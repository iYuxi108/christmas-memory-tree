import { MathUtils } from 'three'
import { TREE_HEIGHT, INTRO_DURATION } from './sceneConfig.js'
import { GreetingTrace } from '../components/GreetingTrace.js'
import { clamp, $ } from '../utils/helpers.js'

const ramp=(t,start,end)=>clamp((t-start)/(end-start),0,1)

export class IntroAnimation {
  elapsed=0
  abort=new AbortController()

  constructor(scene){
    this.scene=scene
    this.button=$('#skipIntro')
    const header=$('.greeting')
    const reduced=matchMedia('(prefers-reduced-motion: reduce)')
    if(reduced.matches){
      header.style.visibility=''
      this.elapsed=INTRO_DURATION
      return
    }
    this.trace=new GreetingTrace(header)
    this.button.hidden=false
    const opts={signal:this.abort.signal}
    this.button.addEventListener('click',this.skip,opts)
    reduced.addEventListener?.('change',this.skip,opts)
    document.addEventListener('keydown',e=>{
      if(e.key==='Escape' && !$('dialog[open]')) this.skip()
    },opts)
    this.update(0)
  }

  skip=()=>this.update(INTRO_DURATION)

  update(dt){
    if(this.elapsed===INTRO_DURATION) return
    const t=this.elapsed=Math.min(INTRO_DURATION,this.elapsed+dt)
    const {uniforms,tree,decor,photos}=this.scene
    uniforms.remaining.value=INTRO_DURATION-t
    tree.foliage.reveal(ramp(t,1.76,4.94))
    tree.ribbon.reveal(ramp(t,2.16,5.34))
    tree.star.scale.setScalar(MathUtils.smoothstep(t,4.48,5.06))
    decor.revealBaubles(TREE_HEIGHT*(1-ramp(t,1.96,5.13)))
    decor.revealGifts(MathUtils.smoothstep(t,4.3,5.2))
    photos.arrival=ramp(t,5.45,INTRO_DURATION)
    if(t===INTRO_DURATION){
      this.dispose()
    }else{
      this.trace.draw(ramp(t,4.53,7.08),MathUtils.smoothstep(t,6.86,INTRO_DURATION))
    }
  }

  dispose(){
    this.abort.abort()
    this.button.hidden=true
    this.trace?.dispose()
    this.trace=null
  }
}
