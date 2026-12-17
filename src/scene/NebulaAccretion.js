import * as T from 'three'
import {focal} from './NebulaCloud.js'

// Small luminous rims in actual 3D. The RGB particle layer sits inside them;
// this light pass deliberately contains no thumbnail textures or opaque discs.
export function accretion(nav,cap=200){
  const geo=new T.BufferGeometry()
  for(const name of ['position','accent','tint']){
    geo.setAttribute(name,new T.BufferAttribute(new Float32Array(cap*3),3).setUsage(T.DynamicDrawUsage))
  }
  const points=new T.Points(geo,new T.ShaderMaterial({
    uniforms:{space:{value:nav.rotation},eye:{value:nav.drift},lens:{value:1},focal:{value:focal},
      time:{value:0},amount:{value:0},collect:{value:0},pixels:{value:1},detail:{value:1}},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      attribute vec3 accent,tint;
      uniform mat3 space;
      uniform vec3 eye;
      uniform float lens,focal,time,amount,collect,pixels,detail;
      varying vec3 tone;
      varying float seed,style,alpha,depth;
      void main(){
        tone=tint;seed=accent.y;style=accent.z;
        float d=length(position);
        float speed=clamp((47.-d)/36.,.10,1.);
        vec3 center=space*(position-eye);
        if(center.z>-.85){
          gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;alpha=depth=0.;return;
        }
        float wave=time*.31+d*.47;
        center.xy+=vec2(cos(wave),sin(wave*.87))*.22*speed;
        float span=accent.x*d;
        depth=clamp(span/max(1.,-center.z)*22.,.25,1.);
        gl_PointSize=clamp(2.13*span*focal*lens*pixels/(-center.z),12.,detail>.5?126.:87.);
        center.xy*=focal*lens/projectionMatrix[1][1];
        gl_Position=projectionMatrix*vec4(center,1.);
        float rank=style<.29?.43:style>.76?1.:.71;
        alpha=smoothstep(.62,1.,amount)*(1.-collect*.78)*mix(.54,.96,speed)*mix(.68,1.,detail)*rank;
      }
    `,
    fragmentShader:`
      uniform float time,detail;
      varying vec3 tone;
      varying float seed,style,alpha,depth;
      float sq(float x){return x*x;}
      void main(){
        vec2 q=2.*gl_PointCoord-1.;
        float t=time*.43;
        float ang=seed*6.283+.19*sin(t+12.*seed);
        vec2 p=mat2(cos(ang),-sin(ang),sin(ang),cos(ang))*q;
        p.y*=.97+.51*pow(sin(seed*26.),2.);
        float r=length(p),a=atan(p.y,p.x);
        float light=cos(a+ang*.82+.37*sin(t));
        float pieces=smoothstep(-.57,.53,.67*sin(a*2.+seed*11.)+.34*cos(a*5.-seed*21.));
        float oneSide=.49+.51*cos(a+seed*13.);
        float arc=style<.27?oneSide*oneSide:mix(.38,1.,oneSide);
        float dust=.74+.26*sin(a*42.+seed*93.+.29*t);
        float churn=.84+.16*cos(a*14.+seed*13.-t);
        float rimAt=.48+.010*cos(a*3.+seed*18.)+.009*sin(a*9.+seed*36.);
        float rim=exp(-sq((r-rimAt)*47.))*(.11+.89*pieces)*dust*churn*arc;
        float rimGlow=exp(-sq((r-rimAt)*15.))*(.10+.90*pieces)*(.56+.44*light)*arc;
        // Separated offset arc and pinprick satellite instead of a solid hoop.
        float crest=smoothstep(.69,.996,cos(a+seed*11.3+t*.39));
        float orbit=exp(-sq((r-.61-.045*sin(a*2.+seed*14.))*65.))*crest*smoothstep(.26,.88,style);
        vec2 satellite=.68*vec2(cos(seed*33.+t*.55),sin(seed*33.+t*.55));
        float jewel=exp(-145.*dot(p-satellite,p-satellite))*.22*smoothstep(.55,.90,style);
        vec2 focus=(.083+.105*seed)*vec2(cos(seed*22.),sin(seed*22.));
        float core=exp(-mix(72.,28.,style)*dot(p-focus,p-focus));
        float veil=exp(-14.6*r*r)*(.32+.15*sin(a*2.+seed*18.));
        float envelope=1.-smoothstep(.70,.92,r);
        vec3 gold=mix(vec3(1.25,.68,.25),vec3(1.,.93,.72),style);
        vec3 warm=mix(gold,tone*1.21,.53);
        vec3 special=warm*(rimGlow*.26+veil*.17)+gold*(rim*(.53+.28*depth)+orbit*.17);
        special+=mix(tone,gold,.37)*(core*(.34+.33*depth)+jewel);
        gl_FragColor=vec4(special,alpha*envelope*(.84+.16*sin(t+seed*36.)));
      }
    `
  }))
  points.frustumCulled=false
  points.visible=false
  points.renderOrder=6
  return points
}
export function averageInk(data){
  const total=[0,0,0]
  let sum=0
  for(let i=0;i<data.pixels.length;i+=4){
    const p=data.pixels,weight=(.5+(p[i]+p[i+1]+p[i+2])/510)*p[i+3]/255
    sum+=weight
    for(let j=0;j<3;j++)total[j]+=weight*(p[i+j]/255)**1.21
  }
  return total.map(x=>Math.min(1,.21+x/Math.max(1,sum)*.90))
}
