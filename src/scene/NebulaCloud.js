import * as T from 'three'
import {geometry,random} from '../utils/helpers.js'
import {passageGLSL} from './NebulaTransition.js'

export const starTiers=[7400,11600,16400]
export const focal=1.63
function formation(tree){
  const rng=random(94017),pos=[],from=[],data=[]
  const start=tree.getAttribute('position')
  for(let i=0;i<starTiers[2];i++){
    const a=rng()*Math.PI*2
    // Equal solid angle with a little irregular density through a wide belt.
    const belt=i%4===0
    const y=belt?(rng()-.5)*(.68+.35*Math.sin(a*2.9)**2)+.29*Math.sin(a*3.7):2*rng()-1
    const r=Math.sqrt(Math.max(0,1-y*y)),d=6.8+rng()**.82*55
    pos.push(d*r*Math.sin(a),d*y,-d*r*Math.cos(a))
    data.push(rng(),rng(),rng())
    const j=Math.floor(rng()*start.count)
    from.push(start.getX(j),start.getY(j),start.getZ(j))
  }
  return geometry({position:[pos,3],origin:[from,3],seed:[data,3]})
}
function stars(foliage,tree,nav,journey){
  const points=new T.Points(formation(tree),new T.ShaderMaterial({
    uniforms:{amount:{value:0},time:{value:0},pixels:{value:1},
      space:{value:nav.rotation},eye:{value:nav.drift},lens:{value:1},focal:{value:focal},journey,
      branchFrame:{value:foliage.matrixWorld}},
    transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec3 origin,seed;
      uniform float amount,time,pixels,lens,focal;
      uniform mat3 space;
      uniform vec3 eye,journey;
      uniform mat4 branchFrame;
      varying vec3 marks;
      varying float fade,spark,soft,trail,crown,bridge;
      ${passageGLSL}
      void main(){
        marks=seed;
        float d=length(position);
        float close=1.-smoothstep(7.,45.,d);
        vec3 local=position-eye;
        local.y+=sin(time*.71+seed.y*8.)*.18*close;
        vec3 dest=space*local;
        dest.xy*=focal*lens/projectionMatrix[1][1];
        vec3 view=dest;
        float journeyFade=1.;
        float dotScale=1.;
        bridge=0.;
        if(abs(journey.y)>.5){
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
      varying vec3 marks;
      varying float fade,spark,soft,trail,crown,bridge;
      void main(){
        vec2 q=gl_PointCoord*2.-1.;
        vec2 p=abs(q);
        float r=length(q);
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
