import * as T from 'three'
import { random,TAU } from '../utils/helpers.js'
import { TREE_HEIGHT } from './sceneConfig.js'

export const radiusAt = y => .06 + (TREE_HEIGHT-y)*.492
export const slots=[
  [-.04,4.34,1.01,-.055],[-.49,2.74,.94,.12],[.91,3.9,.95,-.18],
  [-1.02,5.34,.84,.2],[.65,2.39,.94,-.115],[.36,6.25,.76,-.155],
  [-1.18,2.13,.88,.19],[1.22,1.91,.85,-.17],[.025,1.51,.94,.075],
]

export const prints=Array.from({length:18},(_,i)=>{
  const [a,y,w,roll]=slots[i%slots.length]
  const angle=a+(i>=slots.length ? Math.PI : 0)
  const r=radiusAt(y)+1
  return {angle,y,w,roll,x:r*Math.sin(angle),z:r*Math.cos(angle)}
})

// A single skeletal seed. No needles, device decisions or animation samples
// advance this stream. A notch above each skirt divides the silhouette in thirds.
function layout(){
  const rng=random(2536)
  return Array.from({length:23},(_,i)=>{
    const base=.4+i*.317
    const count=Math.floor(7+radiusAt(base)*8)
    const fold=[1.085,1.042,1.01,.985,.965,.925,.85,.81][i%8]
    return Array.from({length:count},(_,j)=>{
      const angle=TAU*(j+.5*rng())/count+2.4*i
      const y=base+.18*(rng()-.5),reach=radiusAt(y)*(.93+rng()*.15)*fold
      const a=Math.sin(angle),b=Math.cos(angle),sweep=(rng()-.5)*.66,up=.07+rng()*.14
      const twig=(t,side=0,h=0)=>{
        const d=reach*t,w=side+.18*sweep*t*t
        return [a*d+b*w,Math.min(7.62,y+(1-t)*.47+up*t**5+h),b*d-a*w]
      }
      const tip=new T.Vector3(...twig(1.025))
      return {twig,angle,tip,layer:i}
    })
  })
}
export const tiers=layout()
export const branches=tiers.flat()
const delta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b))
export function nearest(list,angle,y){
  const score=b=>Math.hypot(delta(b.angle,angle)*radiusAt(y),b.tip.y-y)
  return list.reduce((best,tip)=>score(tip)<score(best)?tip:best)
}
export const anchors=prints.map(p=>nearest(branches,p.angle,p.y+.76*p.w).tip)
export function free(b,pad=0){
  return !prints.some(p=>Math.abs(b.tip.y-p.y)<.59*p.w+pad &&
    Math.abs(delta(p.angle,b.angle))*(radiusAt(p.y)+.75)<.52*p.w+pad)
}
