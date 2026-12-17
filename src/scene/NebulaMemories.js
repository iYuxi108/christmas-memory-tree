import * as T from 'three'
import {accretion,averageInk} from './NebulaAccretion.js'
import {focal} from './NebulaCloud.js'
import {loadImage,random} from '../utils/helpers.js'

const budget=7000,maxRows=24
// Authored regions loosely echo the reference's distributed small near-spheres,
// without copying any image or treating them as opaque thumbnail billboards.
const pockets=[
  [-.65,.45,24],[-.49,.59,38],[-.28,.25,13],[-.04,.63,26],
  [.22,.53,36],[.50,.38,16],[.72,.20,33],[.62,-.12,36],
  [.39,.015,22],[.01,.095,16],[-.21,-.26,19],[-.51,-.10,31],
  [-.71,-.46,29],[-.36,-.55,16],[-.08,-.61,37],[.31,-.48,21],
  [.46,-.64,34],[.76,-.44,23],[-.73,.11,43],[.03,.36,43],
  [.59,-.42,18],[-.56,-.65,42],[.45,-.65,38],[-.75,.04,37],
  [.71,-.74,44],[-.06,.09,35],[.03,.74,42],[.78,-.22,25],
]
function sample(image,side,square=false){
  const ratio=image.naturalWidth/image.naturalHeight
  if(!Number.isFinite(ratio)||ratio<=0)throw new Error('invalid memory image')
  const width=square?side:Math.max(1,Math.round(side*Math.min(1,ratio)))
  const height=square?side:Math.max(1,Math.round(side*Math.min(1,1/ratio)))
  const canvas=document.createElement('canvas')
  canvas.width=width;canvas.height=height
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  try{
    ctx.drawImage(image,0,0,width,height)
    return {pixels:ctx.getImageData(0,0,width,height).data,width,height,ratio}
  }finally{canvas.width=canvas.height=0}
}

function layer(max,gather,nav){
  const geo=new T.BufferGeometry()
  for(const name of ['position','samplePoint','ink','orbitPoint']){
    geo.setAttribute(name,new T.BufferAttribute(new Float32Array(max*3),3).setUsage(T.DynamicDrawUsage))
  }
  const material=new T.ShaderMaterial({
    uniforms:{time:{value:0},space:{value:nav.rotation},eye:{value:nav.drift},lens:{value:1},focal:{value:focal},amount:{value:0},collect:{value:0},ratio:{value:1},
      pixels:{value:1},aspect:{value:1},selected:{value:gather?1:0}},
    transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec3 ink,samplePoint,orbitPoint;
      uniform float time,lens,focal,amount,collect,aspect,ratio,pixels,selected;
      uniform mat3 space;
      uniform vec3 eye;
      varying vec3 tone;
      varying float flare,fade,cohere,edge;
      void main(){
        float r=samplePoint.z;
        float t=time*.21+r*17.2;
        vec3 p=position;
        float speed=.82;
        if(selected<.5){
          float depth=length(p);
          speed=clamp((47.-depth)/36.,.10,1.);
          vec3 center=space*(p-eye);
          if(center.z>-.9){
            gl_Position=vec4(2.,2.,2.,1.);
            gl_PointSize=1.;tone=vec3(0.);flare=fade=cohere=edge=0.;
            return;
          }
          float wobble=time*.31+depth*.47;
          center.xy+=vec2(cos(wobble),sin(wobble*.87))*.22*speed;
          float radius=samplePoint.x*depth;
          vec2 tilt=orbitPoint.xy;
          tilt.x=tilt.x*.94+orbitPoint.z*space[0][2]*.42;
          center+=vec3(tilt,orbitPoint.z*.24)*radius;
          center.xy*=focal*lens/projectionMatrix[1][1];
          p=center;
        }else p.xy+=vec2(.018*sin(t),.020*cos(t*.71));
        edge=samplePoint.y*(1.-selected);
        float tick=smoothstep(.0,1.,clamp(collect+(.5-r)*.25*sin(collect*3.14159),0.,1.));
        float sy=min(.65,.76*aspect/ratio);
        float sx=min(.76,sy*ratio/aspect);
        vec3 q=vec3(samplePoint.x*sx,samplePoint.y*sy+.044,-7.1);
        p=mix(p,q,tick*selected);
        p.y+=selected*.19*sin(3.14159*tick)*(.5+r);
        vec3 view=selected<.5?p:vec3(p.x*-p.z/projectionMatrix[0][0],p.y*-p.z/projectionMatrix[1][1],p.z);
        gl_Position=projectionMatrix*vec4(view,1.);
        tone=ink;
        flare=step(.96,r)*(1.-tick);
        cohere=tick*selected;
        fade=amount*mix((.62+.34*r)*mix(.71,1.,speed),.99,cohere);
        fade*=mix(1.-.72*collect,smoothstep(.02,.32,collect),selected);
        float fine=(1.50+1.98*r+flare*.68+edge*.37)*(.79+.22*speed);
        // Brief bright flecks lead the transition without flashing the viewport.
        float charge=selected*sin(3.14159*tick);
        fade*=1.+.34*charge;
        float point=mix(fine,5.7+r*1.2,cohere)+charge*1.9;
        gl_PointSize=clamp(point*max(.58,pixels/850.),1.4,9.);
      }
    `,
    fragmentShader:`
      varying vec3 tone;
      varying float flare,fade,cohere,edge;
      void main(){
        vec2 uv=abs(2.*gl_PointCoord-1.);
        float r=length(uv);
        float dot=1.-smoothstep(mix(.12,.25,cohere),.87,r);
        float glint=.39*flare*exp(-min(uv.x,uv.y)*30.)*max(0.,1.-r);
        gl_FragColor=vec4(mix(tone,vec3(1.,.88,.63),edge*.47),(dot+glint+edge*.11*(1.-r))*fade);
      }
    `
  })
  const points=new T.Points(geo,material)
  points.visible=false
  points.frustumCulled=false
  points.renderOrder=gather?14:8
  return points
}

export class NebulaMemories extends T.Group{
  constructor(nav){
    super()
    this.nav=nav
    this.light=accretion(nav)
    this.idle=layer(budget,false,nav)
    this.draw=layer(2500,true,nav)
    this.add(this.light,this.idle,this.draw)
    this.token=0;this.count=0;this.ids=[];this.sources=new Map();this.clusters=0
  }
  async populate(rows){
    const token=++this.token
    // Limit display work independently of the lottery. Every ID is still eligible.
    const display=rows.length>maxRows?Array.from({length:maxRows},(_,i)=>rows[Math.floor(i*rows.length/maxRows)]):rows
    const samples=[]
    for(let i=0;i<display.length;i+=4){
      const batch=await Promise.all(display.slice(i,i+4).map(async item=>{
        try{return {item,data:sample(await loadImage(item.url,'low'),15,true)}}catch{return null}
      }))
      if(token!==this.token)return
      samples.push(...batch.filter(Boolean))
    }
    if(token!==this.token)return
    this.ids=samples.map(({item})=>item.id)
    this.sources.clear()
    this.clusters=samples.length?Math.min(19,Math.max(17,samples.length)):0
    this.count=this.fillOrbs(samples)
  }
  select(item,image,level){
    const data=sample(image,level===0?34:50)
    this.draw.material.uniforms.ratio.value=Math.min(3,Math.max(1/3,data.ratio))
    this.fillDraw(item,data)
  }
  fillOrbs(samples){
    const {position,samplePoint,ink,orbitPoint}=this.idle.geometry.attributes
    const rng=random(78497)
    if(!this.clusters){
      this.idle.geometry.setDrawRange(0,0)
      this.light.geometry.setDrawRange(0,0)
      this.orbs=0
      return 0
    }
    const anchors=[]
    const count=this.clusters
    const colors=samples.map(({data})=>averageInk(data))
    const sphere=(lon,lat,z,radius,index)=>{
      anchors.push({x:z*Math.sin(lon)*Math.cos(lat),y:z*Math.sin(lat),z:-z*Math.cos(lon)*Math.cos(lat),
        radius,item:samples[index%samples.length],tint:colors[index%samples.length],gap:rng()*Math.PI*2,style:rng()})
    }
    for(let sector=0;sector<8;sector++)for(let i=0;i<count;i++){
      const [x,y,z]=pockets[i]
      const lon=.446*x+sector*Math.PI/4+.078*(rng()-.5)
      const lat=.71*y+.065*Math.sin(sector*1.4+i)+.031*(rng()-.5)
      const radius=.009+.014*((44-z)/32)+.005*rng()+(i%9===2?.006:0)
      sphere(lon,lat,z,radius,i+sector*count)
    }
    // A few higher/lower clusters keep the field populated near pitch limits.
    for(let i=0;i<18;i++){
      const z=21+19*rng()
      sphere(i*2.4,(i%2?-1:1)*(.59+.46*rng()),z,.010+.009*rng(),i)
    }
    this.orbs=anchors.length
    const light=this.light.geometry.attributes
    for(const [i,a] of anchors.entries()){
      light.position.setXYZ(i,a.x,a.y,-a.z)
      light.accent.setXYZ(i,a.radius,a.gap/(Math.PI*2),a.style)
      light.tint.setXYZ(i,...a.tint)
    }
    for(const attr of Object.values(light))attr.needsUpdate=true
    this.light.geometry.setDrawRange(0,this.orbs)
    let n=0
    // Interleave clusters so the low tier retains all of them at lower density.
    for(let pass=0;pass<Math.min(52,Math.floor(budget/anchors.length));pass++)for(const [i,anchor] of anchors.entries()){
      const {item,data}=anchor.item
      const angle=(pass*.6180339887%1)*Math.PI*2+anchor.gap
      const interior=pass%2===0||pass%7===0||pass%11===0
      // Missing specks on one side give a broken edge, not a flat line.
      if(!interior&&((pass+i)%11===0||Math.sin(angle+anchor.gap*2)<-.65&&pass%3!==0))continue
      const r=interior?Math.sqrt(rng())*.90:.84+.21*rng()
      const edge=interior?.07:.51+.40*rng()
      const ox=r*Math.cos(angle),oy=r*Math.sin(angle),oz=Math.sqrt(Math.max(0,1-r*r))*(pass%2?-1:1)
      const px=Math.floor((.5+.46*ox)*data.width),py=Math.floor((.5-.46*oy)*data.height)
      const k=px+data.width*py
      const glow=(interior?.14:.23)+.11*Math.max(0,1-r)
      const color=j=>Math.min(1,(data.pixels[k*4+j]/255)**1.34*(interior?1.36:.79)+glow)
      position.setXYZ(n,anchor.x,anchor.y,-anchor.z)
      orbitPoint.setXYZ(n,ox,oy*(.83+.16*Math.sin(i*2.1)**2),oz)
      samplePoint.setXYZ(n,anchor.radius,edge,rng())
      ink.setXYZ(n,color(0),color(1),color(2))
      let source=this.sources.get(item.id)
      if(!source)this.sources.set(item.id,source=[])
      source.push(n++)
    }
    this.idle.geometry.setDrawRange(0,n)
    for(const attr of Object.values(this.idle.geometry.attributes))attr.needsUpdate=true
    return n
  }
  fillDraw(item,data){
    const layer=this.draw
    const attributes=layer.geometry.attributes
    const {position,samplePoint,ink}=attributes
    const {pixels,width,height}=data
    const len=width*height
    const rng=random(1477)
    const source=this.sources.get(item.id)
    const idle=this.idle.geometry.attributes
    const aspect=this.idle.material.uniforms.aspect.value
    const v=new T.Vector3(),origins=[]
    for(const i of source??[]){
      v.fromBufferAttribute(idle.position,i)
      const radius=v.length()*idle.samplePoint.getX(i)
      v.sub(this.nav.drift).applyMatrix3(this.nav.rotation)
      if(v.z>-.9)continue
      v.x+=idle.orbitPoint.getX(i)*radius;v.y+=idle.orbitPoint.getY(i)*radius
      const sx=v.x/(-v.z)*focal*this.nav.lens/aspect,sy=v.y/(-v.z)*focal*this.nav.lens
      if(Math.abs(sx)<1.09&&Math.abs(sy)<1.09)origins.push([sx,sy,v.z])
    }
    for(let k=0;k<len;k++){
      const r=rng(),u=(k%width+.5)/width*2-1,v=1-(Math.floor(k/width)+.5)/height*2
      const a=rng()*Math.PI*2,arc=.29+.8*rng()**.65
      if(origins.length){
        const [sx,sy,d]=origins[(k*19)%origins.length]
        position.setXYZ(k,sx+.036*(rng()-.5),sy+.034*(rng()-.5),d)
      }else position.setXYZ(k,.63*arc*Math.cos(a),.37*arc*Math.sin(a),-7.9-19.5*rng())
      samplePoint.setXYZ(k,u,v,r)
      const color=j=>Math.min(1,(pixels[k*4+j]/255)**1.7*1.08+.024)
      ink.setXYZ(k,color(0),color(1),color(2))
    }
    for(const attr of Object.values(attributes))attr.needsUpdate=true
    layer.geometry.setDrawRange(0,len)
  }
  pose(k,t,level,height,aspect,collect){
    this.idle.visible=k>.01&&this.count>0
    this.draw.visible=k>.01&&collect>0
    this.light.visible=k>.01&&this.count>0
    this.idle.geometry.setDrawRange(0,Math.min(this.count,level===0?2200:level===1?3950:budget))
    this.light.material.uniforms.detail.value=level===0?.34:level===1?.73:1
    for(const points of this.children){
      const u=points.material.uniforms
      u.amount.value=k;u.time.value=t;u.pixels.value=height
      u.lens.value=this.nav.lens;u.collect.value=collect
      if(u.aspect)u.aspect.value=aspect
    }
  }
  clearDraw(){
    this.draw.visible=false
    this.draw.geometry.setDrawRange(0,0)
    for(const attr of Object.values(this.draw.geometry.attributes)){attr.array.fill(0);attr.needsUpdate=true}
  }
  freeze(){this.token++}
  clear(){
    this.freeze();this.count=0;this.ids=[];this.sources.clear();this.clusters=0;this.orbs=0
    this.clearDraw()
    this.light.visible=this.idle.visible=false
    this.light.geometry.setDrawRange(0,0)
    for(const attr of Object.values(this.light.geometry.attributes)){attr.array.fill(0);attr.needsUpdate=true}
    this.idle.geometry.setDrawRange(0,0)
    for(const attr of Object.values(this.idle.geometry.attributes)){attr.array.fill(0);attr.needsUpdate=true}
  }
}
