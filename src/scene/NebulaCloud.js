import * as T from 'three'
import {geometry,random} from '../utils/helpers.js'
import {passageGLSL} from './NebulaTransition.js'

const nearTiers=[7400,11600,16400]
export const starTiers=[10600,17300,25500]
export const focal=1.63
const tau=Math.PI*2

// Original procedural asterisms, not a catalog projection. No lines or labels:
// each little figure is made of stars at fixed angular separations.
const figures=[
  [[-.48,-.60,.57],[-.12,-.38,.89],[.23,-.14,.68],[.56,.17,.93],[.24,.59,.55]],
  [[-.62,.17,.64],[-.29,.56,.78],[.05,.18,.95],[.31,.51,.58],[.65,.16,.70]],
  [[-.62,-.28,.69],[-.26,-.06,.77],[.07,.40,.94],[.36,.08,.63],[.63,-.08,.83]],
  [[-.56,.38,.62],[-.20,.15,.92],[.13,.08,.71],[.24,-.36,.75],[.54,-.18,.62]]
]

function formation(tree){
  const rng=random(94017),distant=random(68121)
  const pos=[],from=[],data=[],field=[]
  const start=tree.getAttribute('position')
  const coordinate=(longitude,y,d)=>{
    const r=Math.sqrt(Math.max(0,1-y*y))
    pos.push(d*r*Math.sin(longitude),d*y,-d*r*Math.cos(longitude))
  }
  const far=(a,y,d,kind,light,temperature)=>{
    coordinate(a,y,d)
    data.push(distant(),distant(),distant())
    field.push(kind,light,temperature)
    from.push(0,0,0)
  }
  const farPoint=()=>{
    const a=distant()*tau
    let lat=Math.asin(2*distant()-1)
    // Form only with pinpoints: a slightly tilted, broken stellar stream
    // interleaved with sparse depth stars and dust gaps. No fog texture.
    if(distant()<.64){
      const spine=-.046+.25*Math.sin(a+.41)+.057*Math.sin(a*3.+.50)
      const width=.128+.285*(.5+.5*Math.sin(a*2.+1.60))**1.7
      const flank=distant()>.49?1:-1
      let off=(.2+.8*distant()**1.32)*width*flank
      const gap=(.5+.5*Math.cos(a*4.-.5))**6
      if(Math.abs(off)<.16&&distant()<gap*.65)off+=.13*flank
      lat=spine+off
    }
    const rank=distant(),light=.19+.63*rank**4.2
    far(a,Math.sin(lat),61+62*distant()**.57,1,light,distant())
  }
  const patterns=()=>{
    for(let i=0;i<12;i++){
      const a=-.12+i*tau/12+.047*Math.sin(i*4.)
      const center=.247+.33*Math.sin(i*2.1)+.069*Math.sin(i*.52)
      const scale=.116+.065*distant(),angle=.7*Math.sin(i*1.2)
      const c=Math.cos(angle),s=Math.sin(angle)
      for(const [u,v,light] of figures[i%figures.length]){
        const temperature=.24+.61*distant()
        far(a+scale*(c*u-s*v),Math.sin(center+scale*(s*u+c*v)),
          72+26*distant(),2,light,temperature)
      }
    }
    for(let i=0;i<24;i++){
      const a=.139+i*2.3999632297,lat=.72*Math.sin(i*2.26)-.082
      const sign=i%2?1:-1,bright=.77+.18*distant()
      const h=.10+.75*distant()
      far(a,Math.sin(lat),74+10*distant(),2,bright,h)
      far(a+sign*(.009+.015*distant()),Math.sin(lat-.009+.014*distant()),
        84+9*distant(),2,bright*.55,i%3===0?.11:Math.min(.97,h+.36))
    }
    // Put a small blue-white and amber pair into the opening field without
    // pointing it at the camera; turning the sky naturally takes it away.
    far(-.128,Math.sin(.326),86,2,.94,.095)
    far(-.104,Math.sin(.337),94,2,.74,.880)
  }
  let closeIndex=0
  for(let level=0;level<starTiers.length;level++){
    for(;closeIndex<nearTiers[level];closeIndex++){
      const a=rng()*tau
      const belt=closeIndex%4===0
      const y=belt?(rng()-.5)*(.68+.35*Math.sin(a*2.9)**2)+.29*Math.sin(a*3.7):2*rng()-1
      coordinate(a,y,6.8+rng()**.82*55)
      data.push(rng(),rng(),rng())
      field.push(0,0,0)
      const j=Math.floor(rng()*start.count)
      from.push(start.getX(j),start.getY(j),start.getZ(j))
    }
    if(!level)patterns()
    while(pos.length/3<starTiers[level])farPoint()
  }
  return geometry({position:[pos,3],origin:[from,3],seed:[data,3],field:[field,3]})
}
function stars(foliage,tree,nav,journey){
  const points=new T.Points(formation(tree),new T.ShaderMaterial({
    uniforms:{amount:{value:0},time:{value:0},pixels:{value:1},
      space:{value:nav.rotation},eye:{value:nav.drift},lens:{value:1},focal:{value:focal},journey,
      branchFrame:{value:foliage.matrixWorld}},
    transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec3 origin,seed,field;
      uniform float amount,time,pixels,lens,focal;
      uniform mat3 space;
      uniform vec3 eye,journey;
      uniform mat4 branchFrame;
      varying vec3 marks,stellar;
      varying float fade,spark,soft,trail,crown,bridge;
      ${passageGLSL}
      void main(){
        marks=seed;
        stellar=field;
        float d=length(position);
        float close=1.-smoothstep(7.,45.,d);
        bool deep=field.x>.5;
        vec3 local=position-eye*(deep?.46:1.);
        local.y+=sin(time*.71+seed.y*8.)*.18*close;
        vec3 dest=space*local;
        dest.xy*=focal*lens/projectionMatrix[1][1];
        vec3 view=dest;
        float journeyFade=1.;
        float dotScale=1.;
        bridge=0.;
        if(!deep&&abs(journey.y)>.5){
          bool leaving=journey.y>0.;
          float front=smoothstep(.8,3.6,-dest.z);
          float reach=leaving?peel(origin,journey.x):land(origin,journey.x,close);
          float morph=leaving?reach:1.-reach;
          vec3 branch=branchWind(origin,reach,journey.z,leaving);
          vec3 start=(viewMatrix*branchFrame*vec4(branch,1.)).xyz;
          float startDepth=max(1.,-start.z),starDepth=max(2.,-dest.z);
          vec2 from=start.xy/startDepth;
          vec2 to=dest.xy/starDepth;
          // Stars that are behind the viewer do not cross the camera plane.
          // The visible streams bend in the existing camera, at real depths.
          bridge=sin(morph*3.14159265);
          float arc=bridge*journey.z*(leaving?.21+.26*seed.y:.36+.39*seed.y);
          vec2 p=wind(mix(from,to,morph),arc);
          p.y+=bridge*(leaving?.029:-.017)*journey.z*(.52+seed.x);
          float depth=mix(startDepth,starDepth,morph);
          view=vec3(p*depth,-depth);
          journeyFade=front*(leaving?smoothstep(.065,.89,reach):
            1.-smoothstep(.3,.98,reach));
          dotScale=mix(.53,1.,morph)+.12*bridge*(1.+seed.z);
        }
        if(view.z>=-.8){
          gl_Position=vec4(2.,2.,2.,1.);
          gl_PointSize=1.;fade=0.;spark=soft=trail=crown=bridge=0.;
          return;
        }
        gl_Position=projectionMatrix*vec4(view,1.);
        if(deep){
          float chief=step(1.5,field.x);
          float handoff=smoothstep(.36,.98,amount);
          if(journey.y>.5)handoff*=smoothstep(.39,.90,journey.x);
          if(journey.y<-.5)handoff*=1.-smoothstep(.12,.64,journey.x);
          fade=handoff*(.92+.08*sin(time*.71+seed.z*6.283));
          float grain=1.48+field.y*1.72;
          float jewel=2.80+field.y*2.98;
          gl_PointSize=clamp(mix(grain,jewel,chief)*max(.71,pixels/858.),1.,8.);
          spark=soft=trail=crown=0.;
          return;
        }
        spark=step(.965,seed.x)*(.46+.54*close);
        crown=step(.989,seed.z)*smoothstep(.43,.74,close);
        soft=step(.78,close)*step(.985,seed.x);
        float beat=pow(.5+.5*sin(seed.y*104.+time*.73),16.);
        trail=step(.983,seed.x)*close*beat+.49*bridge*step(.934,seed.x);
        crown*=1.-.78*bridge;
        fade=amount*journeyFade*(.47+.53*close)*(1.+.51*bridge);
        float px=(1.50+2.95*pow(seed.x,3.4)+4.55*spark+5.30*soft+21.*crown)*(.75+.48*close);
        gl_PointSize=clamp(px*max(.70,pixels/858.)*dotScale,1.,29.);
      }
    `,
    fragmentShader:`
      uniform float time;
      varying vec3 marks,stellar;
      varying float fade,spark,soft,trail,crown,bridge;
      void main(){
        vec2 q=gl_PointCoord*2.-1.;
        vec2 p=abs(q);
        float r=length(q);
        if(stellar.x>.5){
          float chief=step(1.5,stellar.x),temp=stellar.z;
          vec3 neutral=mix(vec3(.71,.83,.99),vec3(1.,.96,.88),smoothstep(.0,.62,temp));
          vec3 hue=mix(neutral,vec3(1.,.70,.43),smoothstep(.66,1.,temp));
          float body=1.-smoothstep(mix(.06,.13,chief),mix(.83,.52,chief),r);
          float focus=exp(-8.3*r*r)*chief*.28;
          // Double stars remain two separate points, not two painted dots.
          gl_FragColor=vec4(hue,fade*(body+focus)*stellar.y*mix(.48,.66,chief));
          return;
        }
        float body=(1.-smoothstep(.09,mix(.71,.25,crown),r))*mix(1.,.65,soft);
        float cross=exp(-min(p.x,p.y)*43.)*exp(-max(p.x,p.y)*4.3)*crown*.98;
        float nearGlow=exp(-10.2*r*r)*crown*.24;
        float bead=exp(-78.*r*r)*crown*.78;
        float tip=exp(-min(p.x,p.y)*25.)*max(0.,1.-r)*spark*.24;
        float halo=exp(-5.8*r*r)*(.38*spark+.31*soft);
        float ray=trail*exp(-abs(q.y-.32*q.x)*26.)*(1.-smoothstep(.15,1.,p.x))*.46;
        vec3 hue=mix(vec3(.96,.94,.89),vec3(.98,.72,.40),smoothstep(.71,1.,marks.y));
        if(marks.y<.13)hue=mix(vec3(.45,.63,.93),hue,.49);
        hue=mix(hue,vec3(1.,.73,.39),bridge*.69);
        float power=(.58+.42*marks.x)*(.87+.13*sin(time*.72+marks.z*45.));
        gl_FragColor=vec4(mix(hue,vec3(1.,.96,.82),crown*.45),fade*power*(body+tip+halo+ray+cross+nearGlow+bead));
      }
    `
  }))
  points.frustumCulled=false
  points.renderOrder=9
  return points
}
export class NebulaCloud extends T.Group {
  constructor(foliage,tree,nav,journey){
    super()
    this.nav=nav
    this.backdrop=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
      uniforms:{amount:{value:0}},
      depthWrite:false,depthTest:false,transparent:true,
      vertexShader:'void main(){gl_Position=vec4(position.xy,1.,1.);}',
      fragmentShader:'uniform float amount;void main(){gl_FragColor=vec4(.0017,.0029,.0085,amount);}'
    }))
    this.backdrop.frustumCulled=false
    this.backdrop.renderOrder=-92
    this.stars=stars(foliage,tree,nav,journey)
    this.add(this.backdrop,this.stars)
    this.visible=false
  }
  pose(amount,sky,time,level,pixels){
    this.visible=amount>.001||sky>.001
    if(!this.visible)return
    this.backdrop.material.uniforms.amount.value=sky
    const u=this.stars.material.uniforms
    u.amount.value=amount;u.time.value=time;u.lens.value=this.nav.lens;u.pixels.value=pixels
    this.stars.geometry.setDrawRange(0,starTiers[level]??starTiers[2])
  }
}
