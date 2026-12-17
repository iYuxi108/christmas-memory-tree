import * as T from 'three'
import { fadeTail } from './Density.js'
import { INTRO_DURATION } from './sceneConfig.js'
import { geometry, random } from '../utils/helpers.js'

export class SnowSystem extends T.Points {
  constructor(uniforms,profile) {
    const rng=random(324), pos=[], params=[]
    for(let i=0;i<profile.snow;i++) {
      pos.push((rng()-.5)*36,rng()*16,(rng()-.5)*32)
      params.push(.32+rng()*.77,i%58===0 ? .31 : .027+rng()**3*.11,rng()*95)
    }
    // Preserve snow crystals and depth-close flakes, trim the far field first.
    const order=Array.from({length:profile.snow},(_,i)=>i)
    const rank=i=>params[i*3+1]>.24?-1:Math.abs(pos[i*3+2])*.24+Math.abs(pos[i*3])
    order.sort((a,b)=>rank(a)-rank(b))
    for(const a of [pos,params]){
      const copy=a.slice()
      order.forEach((i,k)=>{for(let j=0;j<3;j++)a[3*k+j]=copy[3*i+j]})
    }
    super(geometry({position:[pos,3],params:[params,3]}),new T.ShaderMaterial({
      uniforms, transparent:true, depthWrite:false,
      vertexShader:`
        attribute vec3 params;
        uniform float time, height, remaining;
        uniform vec3 tail;
        uniform vec2 nebula;
        varying float opacity,blur,phase,ice;
        void main(){
          vec3 p=position;
          phase=params.z+time*.32;
          ice=step(.25,params.y);
          p.y=mod(p.y-time*params.x,16.);
          p.x+=sin(time*.46+params.z)*.67+sin(phase)*.35;
          p.z+=cos(time*.65+params.z)*.39;
          vec4 mv=modelViewMatrix*vec4(p,1.);
          gl_Position=projectionMatrix*mv;
          float depth=-mv.z;
          blur=1.-smoothstep(3.,10.,depth);
          float size=(params.y*height*projectionMatrix[1][1]*.5)/max(1.,depth);
          gl_PointSize=clamp(size*(1.+blur),1.2,32.);
          opacity=smoothstep(1.7,7.,depth)*smoothstep(0.,.8,p.y)*
            (.33+.64*fract(params.z))*(1.-.5*blur)*(.8+.2*sin(phase*3.));
          opacity*=(1.-.9*smoothstep(5.,${INTRO_DURATION},remaining))*(1.-nebula.x);
          ${fadeTail}
        }`,
      fragmentShader:`
        varying float opacity,blur,phase,ice;
        float flake(vec2 p) {
          float angle=abs(mod(atan(p.y,p.x)+phase+.523599,1.047198)-.523599);
          vec2 q=length(p)*vec2(cos(angle),sin(angle));
          float d=min(abs(q.y),length(q-vec2(.83,0.))-.055);
          d=min(d,max(abs(q.x-.48-q.y)*.7071,q.y-.21));
          d=min(d,max(abs(q.x-.24-q.y)*.7071,q.y-.15));
          return (1.-smoothstep(.014,.085,d))*(1.-smoothstep(.82,.95,q.x));
        }
        void main(){
          vec2 p=gl_PointCoord*2.-1.;
          float r=length(p);
          float a=1.-smoothstep(.23,.94,r);
          a=mix(a,exp(-3.2*r*r)*.67,blur);
          if(ice>.5) a=flake(p)+.18*a;
          gl_FragColor=vec4(1.,.93-.15*ice,.85-.3*ice,a*opacity);
        }`,
    }))
    this.frustumCulled=false
    this.renderOrder=10
  }
}
