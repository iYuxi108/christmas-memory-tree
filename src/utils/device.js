export function deviceProfile() {
  const mobile = matchMedia('(pointer: coarse)').matches || innerWidth < 720
  const small = (navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4
  return {
    mobile, modest: small || mobile,
    pixels: small ? 1050000 : mobile ? 1550000 : 3000000,
    dpr: small ? 1.35 : mobile ? 1.75 : 2,
    particles: small || mobile ? 16200 : 27000,
    snow: small || mobile ? 1050 : 2050,
  }
}

export const levels=[.6241,.79,1]

// A separate clock consumes uncapped visible frame intervals in milliseconds.
// Require a sustained majority of slow samples, and much longer to recover.
export class RenderQuality {
  constructor(level=2){
    this.level=level
    this.pause()
  }
  pause(ms=1200){
    this.cooldown=ms
    this.slow=this.fast=0
  }
  sample(ms,blocked=false){
    if(blocked || ms>500 || ms<=0) this.pause()
    else if(this.cooldown>0) this.cooldown-=ms
    else {
      this.slow=Math.max(0,this.slow+(ms>42?1:-2))
      this.fast=Math.max(0,this.fast+(ms<23?ms:-3*ms))
      const next=this.slow>=36?Math.max(0,this.level-1):
        this.fast>=6000?Math.min(2,this.level+1):this.level
      if(next!==this.level){
        this.level=next
        this.pause(3000)
      }
    }
    return this.level
  }
}
