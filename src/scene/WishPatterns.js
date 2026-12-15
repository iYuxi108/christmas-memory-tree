import { random, TAU } from '../utils/helpers.js'

const {cos,sin,sqrt,PI}=Math
const honey=[1.45,.69,.12], ivory=[1.45,1.18,.72], blue=[.3,1.17,2.3], white=[1.13,1.59,1.98], amber=[1.42,.36,.05]

function snowflake({line,star}){
  for(let k=0;k<6;k++){
    const a=k*PI/3
    const arm=(p,...args)=>line(p.map(([x,y])=>[x*cos(a)+y*sin(a),.12+y*cos(a)-x*sin(a),.11*cos(y*2)]),...args)
    arm([[0,.33],[0,3.26]],white,1.5)
    arm([[0,.33],[.29,.5],[0,1.22],[-.29,.5],[0,.33]],ivory,.92,.018)
    arm([[0,2.68],[.14,2.92],[0,3.33],[-.14,2.92],[0,2.68]],blue,1,.022)
    for(const d of [-1,1]){
      arm([[0,.84],[d*.71,1.23],[d*1.04,1.20]],blue,.94)
      arm([[0,1.18],[d*.92,2.03]],white,1.33)
      arm([[d*.52,1.65],[d*1.04,1.68]],blue,.77)
      arm([[0,1.85],[d*.72,2.53]],blue,1.5)
      arm([[0,2.35],[d*.46,2.81]],ivory,1.04)
    }
    const b=a+PI/6
    star(2.87*sin(b),.12+2.87*cos(b),.21,ivory,4,1.13,b)
  }
  star(0,.12,.58,white,6,1.4)
}

function crescent({line,curve,star,add,rand}){
  const outer=t=>{const a=1.24+4.79*t;return [-.43+2.86*cos(a),.19+2.86*sin(a)]}
  const top=outer(0),bottom=outer(1)
  curve(outer,honey,1.5,.052)
  const inner=t=>{
    const u=1-t
    return top.map((v,i)=>v*u**3+3*u*u*t*[-2.85,1.64][i]+3*u*t*t*[-1.23,-2.41][i]+t**3*bottom[i])
  }
  curve(inner,ivory,1.16,.036)
  add(19,t=>{
     const a=outer(t),b=inner(t),h=rand()
     return [a[0]+(b[0]-a[0])*h,a[1]+(b[1]-a[1])*h,.61*sin(h*PI)*sin(PI*t),rand()<.6?honey:amber,.032]
  })
  const x=top[0]
  line([top,[x,1.13]],ivory,.43,.01)
  star(x,.32,.86,honey,5,1.37)
  star(x,.32,.67,ivory,5,.56)
  for(const [x,y,s] of [[2.26,1.93,.33],[3.15,.9,.14],[-.56,1.62,.14],[2.5,-1.25,.25],[-3.6,1.88,.18],[1.32,-2.21,.14]]){
    star(x,y,s,white,4,1.13)
  }
}

function reindeer({bez,star,add,rand}){
  for(const d of [-1,1]){
    const mirror=([x,y])=>[d*x,y]
    const b=(v,col=honey,w=1,r=.036)=>bez(...v.map(mirror),col,w,r)
    b([[0,-2.83],[.46,-2.83],[.57,-2.54],[.66,-2.15]],ivory,1.35)
    b([[.66,-2.15],[.8,-1.92],[1.1,-1.72],[1.01,-.9]],honey,1.28)
    b([[1.01,-.9],[.93,-.19],[.32,-.16],[0,-.19]],honey,1.1)
    b([[.95,-.69],[1.43,-.05],[1.91,-.31],[2.28,-.38]],ivory,1.23)
    b([[2.28,-.38],[2,-.98],[1.45,-1.22],[1.01,-.94]],honey,1.36)
    b([[1.27,-.84],[1.53,-.75],[1.74,-.56],[1.98,-.49]],amber,.9)
    b([[.36,-1.31],[.47,-1.24],[.69,-1.26],[.77,-1.12]],ivory,1.7,.018)
    b([[.36,-1.31],[.53,-1.56],[.66,-1.35],[.7,-1.25]],honey,.91,.015)
    b([[.73,-.45],[.32,.75],[2.99,.47],[2.72,3.07]],honey,1.88,.065)
    b([[1.45,.58],[1.64,1.26],[.79,1.96],[1.38,3.32]],ivory,1.36)
    b([[1.24,2.21],[1.16,2.61],[.65,2.58],[.57,3.04]],honey,.9)
    b([[1.39,1.35],[1.56,1.94],[2.01,2.13],[1.92,2.71]],honey,1.08)
    b([[2.14,1.13],[2.67,1.41],[3.34,1.31],[3.68,2.26]],ivory,1.22)
    b([[2.67,2.21],[2.68,2.58],[3.21,2.75],[3.18,3.14]],honey,.81)
    b([[.74,.04],[.83,.58],[.28,.85],[.48,1.62]],honey,1.03)
    b([[.47,.98],[.44,1.32],[.84,1.55],[.87,1.91]],ivory,.7)
    star(d*3.12,.5,.16,ivory,4,.71)
  }
  star(0,-.7,.29,ivory,4,1.1)
  add(1.4,t=>[.29*cos(t*TAU)*sqrt(rand()),-2.27+.18*sin(t*TAU)*sqrt(rand()),.53,[2,.115,.028],.018])
}

function planet({curve,star,add,rand}){
  const axis=.37
  const rotate=(x,y,z)=>[x*cos(axis)-y*sin(axis),y*cos(axis)+x*sin(axis)+.18,z]
  const radius=2.23
  curve(t=>rotate(radius*cos(t*TAU),radius*sin(t*TAU),0),ivory,1.32,.042)
  add(37,u=>{
    const phi=rand()*TAU, v=2*u-1, r=sqrt(1-v*v)*radius
    const band=.5+.5*sin(18*v+.5*sin(36*v))
    const col=band<.25?[.17,.37,.8]:band<.6?[.36,.81,1.52]:[.61,1.16,1.49]
    return [...rotate(r*cos(phi),radius*v,r*sin(phi)),col,.035]
  })
  for(const [r,weight,col,width] of [[3.07,.57,ivory,.019],[3.37,1.5,honey,.087],[3.67,.66,amber,.028],[3.96,1,ivory,.014]]){
    add(13*weight,t=>{
      const a=t*TAU
      const x=cos(a)*r,y=-sin(a)*r*.246,z=sin(a)*r*.88
      if(z<0 && x*x+y*y<radius**2) return null
      return [...rotate(x,y,z),col,width]
    })
  }
  star(-2.76,1.7,.37,ivory,4,1.63)
  star(2.7,-1.28,.19,white,4,1.83)
  star(1.95,2.82,.18,honey,4,1.14)
}

const patterns=[snowflake,crescent,reindeer,planet]

// Skip the previous index without retrying, even for a constant random source.
export function nextPattern(previous=-1,roll=Math.random()){
  const count=patterns.length
  if(previous<0) return Math.floor(roll*count)
  const index=Math.floor(roll*(count-1))
  return index>=previous ? index+1 : index
}

// A seeded sampler keeps the same silhouette and palette on repeat visits.
// Stroke weights are proportional to arc length, including the curved antlers.
export function samplePattern(index,n){
  const rand=random(873+index)
  const strokes=[]
  let total=0
  function add(weight,fn){
    total+=weight
    strokes.push({end:total,fn})
  }
  function line(pts,color=ivory,weight=1,blur=.032){
    for(let i=1;i<pts.length;i++){
      const [x,y,z=0]=pts[i-1], [a,b,c=0]=pts[i]
      add(weight*Math.hypot(a-x,b-y,c-z),u=>[x+(a-x)*u,y+(b-y)*u,z+(c-z)*u,color,blur])
    }
  }
  function curve(fn,col,w,r){
    line(Array.from({length:61},(_,i)=>fn(i/60)),col,w,r)
  }
  function bez([x,y],[a,b],[c,d],[e,f],col,w,r){
    curve(t=>{
      const v=1-t
      return [v**3*x+3*t*v*v*a+3*t*t*v*c+t**3*e,v**3*y+3*t*v*v*b+3*t*t*v*d+t**3*f]
    },col,w,r)
  }
  function star(x,y,size,col,points=5,w=1,tilt=0){
    const ring=[]
    for(let i=0;i<=points*2;i++){
      const a=PI*i/points+tilt,r=size*(i%2?(points===4?.2:.43):1)
      ring.push([x+r*sin(a),y+r*cos(a)])
    }
    line(ring,col,w,.018)
  }

  patterns[index]({line,curve,bez,star,add,rand})
  const scale=patterns[index]===snowflake ? .94 : 1
  const jitter=()=>rand()+rand()+rand()-1.5
  const positions=new Float32Array(n*4),colors=new Float32Array(n*3)
  for(let i=0;i<n;){
    let a=0,b=strokes.length-1,r=rand()*total
    while(a<b){
      const mid=(a+b)>>1
      if(strokes[mid].end<r)a=mid+1
      else b=mid
    }
    const v=strokes[a].fn(rand())
    if(!v)continue
    const [x,y,z,col,width]=v
    const dust=rand()**6
    const h=width+.32*dust
    positions.set([(x+jitter()*h)*scale,(y+jitter()*h)*scale,z+jitter()*(.087+dust*.44),Math.min(.999,Math.hypot(x,y)/4.16)],i*4)
    colors.set(col,i*3)
    i++
  }
  return {positions,colors}
}
