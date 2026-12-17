import * as T from 'three'
import { TREE_HEIGHT, STAR_Y, STAR_RADIUS, INTRO_DURATION } from './sceneConfig.js'
import { geometry, random, TAU } from '../utils/helpers.js'
import { balance, fadeTail } from './Density.js'
import { wishShader } from './StarWish.js'
import { passageGLSL } from './NebulaTransition.js'

import { tiers, radiusAt } from './BranchLayout.js'
export { radiusAt }
const {sin, cos, pow} = Math

// Point diameters are in world units, scaled by actual framebuffer height.
export function sparkles(data, uniforms, treeParticles=false) {
  const attributes={position:[data.pos,3], tint:[data.color,3], params:[data.attr,3]}
  const defines=treeParticles ? {TREE_PARTICLES:1} : {}
  if(data.orbit){
    attributes.orbit=[data.orbit,3]
    defines.RIBBON=1
  }
  const geo = geometry(attributes)
  if(treeParticles){
    const n=geo.attributes.position.count
    geo.setAttribute('wishTarget',new T.BufferAttribute(new Float32Array(n*4),4).setUsage(T.DynamicDrawUsage))
    geo.setAttribute('wishColor',new T.BufferAttribute(new Float32Array(n*3),3).setUsage(T.DynamicDrawUsage))
  }
  return new T.Points(geo, new T.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false, blending:T.AdditiveBlending,
    defines,
    vertexShader:`
      attribute vec3 tint, params;
      #ifdef RIBBON
        attribute vec3 orbit;
        uniform float dissolve, musicPulse;
        uniform sampler2D ribbonTable;
        vec3 along(float u,int row) {
          float at=u*640.;
          int i=min(639,int(at));
          return mix(texelFetch(ribbonTable,ivec2(i,row),0).xyz,
            texelFetch(ribbonTable,ivec2(i+1,row),0).xyz,at-float(i));
        }
      #endif
      #ifdef TREE_PARTICLES
        attribute vec4 wishTarget;
        attribute vec3 wishColor;
        uniform float wishTime, flowStrength;
        uniform vec3 nebulaJourney;
        ${passageGLSL}
        // Curl of a low frequency moving potential. The animation phase is
        // absolute rather than integrated, so FPS never changes the stream.
        vec3 flow(vec3 region,float seconds,float seed){
          vec3 q=region*.76+vec3(.84,-.53,.69)*seconds;
          vec3 v=vec3(-sin(q.y),sin(q.x),0.);
          if(flowStrength>.6) v+=.62*vec3(cos(q.z),-sin(q.z+q.x),cos(q.x)*sin(q.y));
          return v*flowStrength*(.62+.19*seed);
        }
      #endif
      uniform float time, height, remaining;
      uniform vec2 nebula;
      uniform vec3 tail;
      varying vec3 light;
      varying float flare, opacity;
      void main() {
        vec3 local = position;
        float spaceFade=1.-nebula.x;
        opacity = 1.;
        #ifdef RIBBON
          // Move along the spiral independently of the slow rotation of the tree.
          // Each loop fades through zero at the top and bottom.
          float speed=.016+.009*fract(params.y);
          float path=fract(orbit.x+time*speed);
          vec3 center=along(path,0);
          vec3 tangent=normalize(along(path,1));
          vec3 side=normalize(cross(tangent,vec3(0.,1.,0.)));
          local=center+side*orbit.y+cross(side,tangent)*orbit.z;
          local-=tangent*.57*abs(orbit.y);
          opacity=smoothstep(0.,.022,min(path,1.-path));
          opacity*=1.-smoothstep(1.95+path*3.15,2.4+path*3.15,remaining);
          opacity*=1.-dissolve;
        #endif
        #ifdef TREE_PARTICLES
          // Stable per-point phase keeps motion continuous at any frame rate.
          float seed = fract(params.y * 7.31);
          float phase = params.y + time * (.48 + .46 * seed);
          float drift = .036 * smoothstep(.68, .96, seed);
          local += drift * vec3(sin(phase), .72*cos(phase*.81), cos(phase));
          opacity = .83 + .11 * sin(params.y*2.7) + .06 * sin(phase);
          if(remaining>2.35){
            // A loose stream rises to the crown, then winds down to each twig.
            float down=1.-clamp(position.y/${TREE_HEIGHT},0.,1.);
            float end=5.72-3.07*down-.28*seed;
            float land=1.-smoothstep(end,end+.94,remaining);
            float scatter=fract(params.y*23.17);
            float trail=fract(params.y*13.73);
            float spread=1.-smoothstep(6.12,7.48,remaining);
            float level=clamp((remaining-2.65)/3.07,0.,1.);
            float tail=trail*trail;
            float angle=level*12.+tail*8.+remaining*1.55;
            float radius=(1.-level)*2.8+.18+tail*2.9+scatter*.42;
            float y=.5+level*7.-tail*(1.2+level*4.8);
            vec3 arc=vec3(sin(angle)*radius,y,cos(angle)*radius);
            arc+=vec3(sin(params.y),cos(params.y*2.),cos(params.y))*(.08+.55*scatter*scatter);
            vec3 dust=vec3(sin(params.y)*scatter*7.,3.9+cos(params.y*4.8)*scatter*4.,cos(params.y)*scatter*5.);
            vec3 source=mix(dust,arc,spread);
            float envelope=smoothstep(0.,.72,${INTRO_DURATION}-remaining)*(1.-land);
            local=mix(source,local,land)+envelope*flow(source,${INTRO_DURATION}-remaining,seed);
            float glow=(.008+.035*trail)*smoothstep(0.,.65,${INTRO_DURATION}-remaining);
            opacity*=mix(glow,1.,land*land);
          }
          if(abs(nebulaJourney.y)>.5){
            bool leaving=nebulaJourney.y>0.;
            float crossing=leaving?peel(position,nebulaJourney.x):
              land(position,nebulaJourney.x,.65+.35*seed);
            local=branchWind(local,crossing,nebulaJourney.z,leaving);
            spaceFade=leaving?1.-smoothstep(.19,.89,crossing):smoothstep(.18,.86,crossing);
          }
        #endif
        #if !defined(TREE_PARTICLES) && !defined(RIBBON)
          opacity*=1.-smoothstep(1.9,3.1,remaining);
        #endif
        vec4 p = modelViewMatrix * vec4(local,1.);
        float pulse = .5+.5*sin(params.y + time*(.85+fract(params.y)*2.2));
        float signal = .28+.62*pulse + 1.7*pow(pulse,14.);
        light = tint*signal;
        #ifdef RIBBON
          float crest=.5+.5*cos(path*${TAU*8}-time*2.1);
          light*=(.64+1.55*pow(crest,7.))*(1.+min(.17,musicPulse));
        #endif
        #ifdef TREE_PARTICLES
          light *= 1.18 + .06*sin(time*.83);
          ${wishShader}
        #endif
        ${fadeTail}
        opacity*=spaceFade;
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
  const pos = [], col = [], twigs = [], layers=[]
  for(let i=0;i<23;i++) {
    layers.push(pos.length/3)
    for(const {twig} of tiers[i]){
      twigs.push(twig)
      // Dark, slender cores under the warm needle sprays.
      pos.push(...twig(.14,-.054),...twig(.14,.054),...twig(1.04))
      col.push(.008,.011,.006, .013,.017,.012, .21,.086,.02)
      // Overlapping asymmetric sprays leave gaps between the tips.
      for(let k=0;k<(profile.modest ? 68:115);k++) {
        const t=.34+.635*rng()
        const side=(rng()-.5)*.72*(1.3-t)
        const h=rng()*.21
        const v=twig(t,side,h)
        const w=twig(t+.025,side+.04+rng()*.04,h-.046)
        const tip=twig(t+.035+rng()*.054,side*1.7+(rng()-.5)*.19,h+rng()*.17)
        const f=(.39+rng()*.87)*(i%8>5?.58:1.1)
        pos.push(...v,...w,...tip)
        col.push(.006*f,.011*f,.008*f,.013*f,.017*f,.008*f,
          (.042+.07*rng())*f,.063*f,.018*f)
      }
    }
  }
  const mesh = new T.Mesh(geometry({position:[pos,3],color:[col,3]}),
    new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}))
  const vertices=pos.length/3
  layers.push(vertices)
  group.reveal=(progress,fromBase=false)=>{
    if(fromBase){mesh.geometry.setDrawRange(0,layers[Math.round(progress*23)]);return}
    const start=layers[Math.round((1-progress)*23)]
    mesh.geometry.setDrawRange(start,vertices-start)
  }
  group.add(mesh)
  for(let n=0;n<profile.particles;n++){
    const twig=twigs[Math.floor(rng()*twigs.length)]
    const t=.54+.55*Math.pow(rng(),.43)
    const [x,y,z]=twig(t,(rng()-.5)*.67*(1.45-t),rng()*.38-.07)
    const w=rng()**4
    const big=rng()<.005
    points.dot(x,y,z, big ? .27+rng()*.27 : .049+w*.119,
      big ? 4+rng()*4 : (.46+w*3.65)*(.47+rng()), big ? .9:0)
  }
  balance(points,profile.particles,i=>{
    const k=3*i
    const angle=Math.atan2(points.pos[k],points.pos[k+2])+Math.PI
    return 16*Math.floor(points.pos[k+1]/.85)+Math.floor(angle*12/TAU)
  })
  // Fine flying embers beyond the branch tips.
  for(let i=0;i<1700;i++){
    const y=rng()*7.8, a=rng()*TAU, r=radiusAt(y)+.18+rng()**2*1.36
    points.dot(sin(a)*r,y,cos(a)*r,.042+rng()*.084,.44+rng()**3*2.95)
  }
  const particles=sparkles(points,uniforms,true)
  group.add(particles)
  return particles
}

function spiral(uniforms) {
  const group = new T.Group()
  const rng=random(312), lights=lightData(912)
  lights.orbit=[]
  const path=[]
  function sample(t,d=0,h=0) {
    const a=t*TAU*4.25-1.73
    const y=.39+t*7.01+.16*sin(a*1.38+.5)
    const r=radiusAt(y)+.57+.29*sin(a+.65)+.105*cos(2*a)+d
    return new T.Vector3(sin(a)*r,y+h,cos(a)*r)
  }
  for(let i=0;i<=420;i++) path.push(sample(i/420))
  const curve=new T.CatmullRomCurve3(path)
  curve.arcLengthDivisions=4096
  group.curve=curve
  // Two rows share precisely the same 641 knots as the tube. Manually
  // interpolate them, including on mobile GPUs without float linear filtering.
  const knots=new Float32Array(641*2*4)
  for(let i=0;i<=640;i++){
    curve.getPointAt(i/640).toArray(knots,4*i)
    curve.getTangentAt(i/640).toArray(knots,4*(i+641))
  }
  const table=new T.DataTexture(knots,641,2,T.RGBAFormat,T.FloatType)
  table.needsUpdate=true
  const tube=new T.TubeGeometry(curve,640,.008,5,false)
  group.add(new T.Mesh(tube,new T.MeshBasicMaterial({color:new T.Color(2.4,.94,.16)})))
  group.reveal=(progress,fromBase=false)=>{
    if(fromBase){tube.setDrawRange(0,Math.round(progress*640)*5*6);return}
    const start=Math.round((1-progress)*640)*5*6
    tube.setDrawRange(start,tube.index.count-start)
  }
  for(let i=0;i<5300;i++){
    const t=rng(), spread=rng()**3
    const d=spread*(rng()-.5)*.46,h=spread*(rng()-.5)*.42
    const v=curve.getPointAt(t)
    lights.orbit.push(t,d,h)
    lights.dot(v.x,v.y,v.z,.032+rng()**3*.113,.55+3.6*rng())
  }
  for(let i=0;i<90;i++){
    const t=(i+.3)/90, v=curve.getPointAt(t)
    lights.orbit.push(t,0,0)
    lights.dot(v.x,v.y,v.z,.13+rng()*.18,3.8,.65)
  }
  // Mix core lights through the whole range; keep the final calibration point.
  for(let i=0;i<90;i++){
    if(i===45) continue
    const a=i*3+5300*3,b=i*3*57
    for(const list of [lights.pos,lights.orbit,lights.color,lights.attr])
      for(let k=0;k<3;k++) [list[a+k],list[b+k]]=[list[b+k],list[a+k]]
  }
  balance(lights,5300,i=>Math.floor(lights.orbit[i*3]*48))
  group.add(sparkles(lights,{...uniforms,ribbonTable:{value:table},musicPulse:uniforms.musicPulse??{value:0}}))
  return group
}

function star() {
  const root=new T.Group()
  const pos=[], color=[]
  const rim=i=>{
    const angle=i*TAU/10
    const r=i%2 ? .29 : STAR_RADIUS
    return [sin(angle)*r,cos(angle)*r,0]
  }
  for(let i=0;i<10;i++){
    const p=rim(i), q=rim(i+1)
    const f=i%2 ? 1.02 : .13
    // Both faces need the same raised golden rim as the camera moves behind the tree.
    for(const sign of [-1,1]){
      pos.push(0,0,sign*.21,...p,...q)
      color.push(1.64,.76,.19, .91,f*.67,f*.15, .95,f*.88,f*.27)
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
    this.particles=branches(this.foliage,uniforms,profile)
    this.ribbon=spiral(uniforms)
    this.star=star()
    this.star.position.y=STAR_Y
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
