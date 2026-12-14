import * as T from 'three'
import { geometry, random, TAU } from '../utils/helpers.js'

export const radiusAt = y => .06 + (7.65 - y) * .492
const {sin, cos, pow} = Math

// Point diameters are in world units, scaled by actual framebuffer height.
export function sparkles(data, uniforms, treeParticles=false) {
  const geo = geometry({position:[data.pos,3], tint:[data.color,3], params:[data.attr,3]})
  return new T.Points(geo, new T.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false, blending:T.AdditiveBlending,
    defines:treeParticles ? {TREE_PARTICLES:1} : {},
    vertexShader:`
      attribute vec3 tint, params;
      uniform float time, height;
      varying vec3 light;
      varying float flare, opacity;
      void main() {
        vec3 local = position;
        opacity = 1.;
        #ifdef TREE_PARTICLES
          // Stable per-point phase keeps motion continuous at any frame rate.
          float seed = fract(params.y * 7.31);
          float phase = params.y + time * (.48 + .46 * seed);
          float drift = .036 * smoothstep(.68, .96, seed);
          local += drift * vec3(sin(phase), .72*cos(phase*.81), cos(phase));
          opacity = .83 + .11 * sin(params.y*2.7) + .06 * sin(phase);
        #endif
        vec4 p = modelViewMatrix * vec4(local,1.);
        float pulse = .5+.5*sin(params.y + time*(.85+fract(params.y)*2.2));
        float signal = .28+.62*pulse + 1.7*pow(pulse,14.);
        light = tint*signal;
        #ifdef TREE_PARTICLES
          light *= 1.18 + .06*sin(time*.83);
        #endif
        flare = params.z;
        gl_Position = projectionMatrix*p;
        gl_PointSize = max(1.6, params.x*height*projectionMatrix[1][1]*.5/(-p.z));
      }`,
    fragmentShader:`
      varying vec3 light;
      varying float flare, opacity;
      void main() {
        vec2 q=abs(gl_PointCoord*2.-1.);
        float r=length(q);
        float core = (1.-smoothstep(.08,.32,r)) + .23*exp(-4.6*r);
        float star = max(0.,1.-r) * exp(-min(q.x,q.y)*36.) * flare;
        gl_FragColor = vec4(light*(core+star),opacity);
      }`,
  }))
}

export function lightData(seed) {
  const rng = random(seed)
  return {
    pos:[], color:[], attr:[],
    dot(x,y,z,size,power,flare=0) {
      const mix = rng()
      this.pos.push(x,y,z)
      this.color.push(power, power*(.225+mix*.28), power*(.022+mix**7*.27))
      this.attr.push(size, rng()*100, flare)
    }
  }
}

function branches(group, uniforms, profile) {
  const rng = random(2536), points = lightData(981)
  const pos = [], col = [], twigs = []
  for(let i=0;i<23;i++) {
    const y0=.4+i*.317
    const count=Math.floor(7+radiusAt(y0)*8)
    for(let j=0;j<count;j++){
      const theta=TAU*(j+rng()*.5)/count+2.4*i
      const y=y0+.18*(rng()-.5)
      const reach=radiusAt(y)*(.89+rng()*.2)
      const a=sin(theta), b=cos(theta), sweep=(rng()-.5)*.66
      const ht=.07+rng()*.14
      const twig = (t,side,h) => {
        const d=reach*t
        const w=side+.18*sweep*t*t
        return [a*d+b*w,Math.min(7.62,y+(1-t)*.47+ht*pow(t,5)+h),b*d-a*w]
      }
      twigs.push(twig)
      // Overlapping asymmetric sprays leave gaps between the tips.
      for(let k=0;k<(profile.modest ? 68:115);k++) {
        const t=.34+.635*rng()
        const side=(rng()-.5)*.72*(1.3-t)
        const h=rng()*.21
        const v=twig(t,side,h)
        const w=twig(t+.025,side+.04+rng()*.04,h-.046)
        const tip=twig(t+.035+rng()*.054,side*1.7+(rng()-.5)*.19,h+rng()*.17)
        const f=.45+rng()*.8
        pos.push(...v,...w,...tip)
        col.push(.006*f,.011*f,.008*f,.013*f,.017*f,.008*f,
          (.042+.07*rng())*f,.063*f,.018*f)
      }
    }
  }
  const mesh = new T.Mesh(geometry({position:[pos,3],color:[col,3]}),
    new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}))
  group.add(mesh)
  for(let n=0;n<profile.particles;n++){
    const twig=twigs[Math.floor(rng()*twigs.length)]
    const t=.54+.55*Math.sqrt(rng())
    const [x,y,z]=twig(t,(rng()-.5)*.67*(1.45-t),rng()*.38-.07)
    const w=rng()**4
    const big=rng()<.005
    points.dot(x,y,z, big ? .27+rng()*.27 : .049+w*.119,
      big ? 4+rng()*4 : (.42+w*3.3)*(.47+rng()), big ? .9:0)
  }
  // Fine flying embers beyond the branch tips.
  for(let i=0;i<1700;i++){
    const y=rng()*7.8, a=rng()*TAU, r=radiusAt(y)+.18+rng()**2*1.36
    points.dot(sin(a)*r,y,cos(a)*r,.042+rng()*.084,.44+rng()**3*2.95)
  }
  group.add(sparkles(points,uniforms,true))
}

function spiral(uniforms) {
  const group = new T.Group()
  const rng=random(312), lights=lightData(912)
  const path=[]
  function sample(t,d=0,h=0) {
    const a=t*TAU*4.25-1.73
    const y=.39+t*7.01+.16*sin(a*1.38+.5)
    const r=radiusAt(y)+.57+.21*sin(a+.65)+d
    return new T.Vector3(sin(a)*r,y+h,cos(a)*r)
  }
  for(let i=0;i<=420;i++) path.push(sample(i/420))
  const curve=new T.CatmullRomCurve3(path)
  group.add(new T.Mesh(new T.TubeGeometry(curve,640,.012,5,false),
    new T.MeshBasicMaterial({color:new T.Color(4.1,1.49,.14)})))
  for(let i=0;i<5300;i++){
    const t=rng(), spread=rng()**3
    const v=sample(t,spread*(rng()-.5)*.46,spread*(rng()-.5)*.42)
    lights.dot(v.x,v.y,v.z,.038+rng()**3*.125,.55+3.6*rng())
  }
  for(let i=0;i<90;i++){
    const v=sample((i+.3)/90)
    lights.dot(v.x,v.y,v.z,.17+rng()*.23,4.2,.65)
  }
  group.add(sparkles(lights,uniforms))
  return group
}

function star() {
  const root=new T.Group()
  const pos=[], color=[]
  const rim=i=>{
    const angle=i*TAU/10
    const r=i%2 ? .29 : .68
    return [sin(angle)*r,cos(angle)*r,0]
  }
  for(let i=0;i<10;i++){
    const p=rim(i), q=rim(i+1)
    const f=i%2 ? 1.02 : .13
    // Both faces need the same raised golden rim as the camera moves behind the tree.
    for(const sign of [-1,1]){
      pos.push(0,0,sign*.21,...p,...q)
      color.push(2.2,1.02,.27, 1.2,f,f*.24, 1.25,f*1.2,f*.35)
      const a=p.map(x=>x*.934), b=q.map(x=>x*.934)
      a[2]=b[2]=sign*.022
      pos.push(...p,...q,...a,...a,...q,...b)
      for(let j=0;j<6;j++) color.push(6,3.6,1.85)
    }
  }
  root.add(new T.Mesh(geometry({position:[pos,3],color:[color,3]}),
    new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true})))
  return root
}

export class ChristmasTree extends T.Group {
  constructor(uniforms,profile) {
    super()
    this.foliage=new T.Group()
    branches(this.foliage,uniforms,profile)
    this.ribbon=spiral(uniforms)
    this.star=star()
    this.star.position.y=8.02
    this.add(this.foliage,this.ribbon,this.star)
  }
  update(t) {
    const breath=sin(t*.83)
    this.foliage.scale.set(1+.008*breath,1+.003*breath,1+.008*breath)
    this.foliage.rotation.y=.036*sin(t*.36)
    this.ribbon.rotation.y=t*.095
    // The camera orbits the entire tree. Keep the crown in the branches' frame.
    this.star.rotation.y=this.foliage.rotation.y
  }
}
