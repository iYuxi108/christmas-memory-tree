import * as T from 'three'
import { geometry, random, TAU } from '../utils/helpers.js'
import { radiusAt } from './ChristmasTree.js'

// One draw per shape, with independent transforms and wrapping colors.
function batch(group, geo, material, parts) {
  const mesh=new T.InstancedMesh(geo,material,parts.length)
  parts.forEach(([matrix,color],i)=>{
    mesh.setMatrixAt(i,matrix)
    if(color) mesh.setColorAt(i,new T.Color(color))
  })
  group.add(mesh)
  return mesh
}
function transform(x,y,z,w,h,d,yaw=0,parent) {
  const m=new T.Matrix4().makeRotationY(yaw)
  m.scale(new T.Vector3(w,h,d)).setPosition(x,y,z)
  if(parent) m.premultiply(parent)
  return m
}

function baubles(group) {
  const balls=[], caps=[], rng=random(921)
  for(let i=0;i<13;i++){
    const y=.95+i*.48
    const count=Math.round(radiusAt(y)*5+2)
    for(let j=0;j<count;j++){
      const angle=TAU*(j+.27*rng())/count+2.4*i
      const r=radiusAt(y)+.08+rng()*.1
      const size=(.097+rng()*.076)*(1-i*.025)
      const x=r*Math.sin(angle), z=r*Math.cos(angle), h=y+.27*rng()
      balls.push([transform(x,h,z,size,size,size),rng()<.58?0xd30719:0xffbd41])
      caps.push([transform(x,h+size,z,size*.34,size*.45,size*.34)])
    }
  }
  // Analytic reflections of sky, snow, warm windows and fairy lights.
  const paint=new T.ShaderMaterial({
    vertexShader:`
      varying vec3 n, base;
      void main(){
        base=instanceColor;
        n=normalMatrix*normal;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 n,base;
      void main(){
        vec3 N=normalize(n);
        float rim=pow(1.-abs(N.z),2.);
        vec3 R=reflect(vec3(0.,0.,-1.),N);
        vec3 c=base*(.1+1.1*max(0.,N.y)+.95*max(0.,-N.y-.31));
        c+=vec3(.9,.38,.08)*(.65*rim+.22*exp(-abs(R.y-.16)*10.));
        c+=vec3(.86,.85,1.)*pow(max(0.,dot(N,normalize(vec3(-.44,.58,.69)))),54.)*2.6;
        c+=vec3(1.,.54,.13)*pow(max(0.,dot(N,normalize(vec3(.74,.1,.66)))),78.)*2.3;
        c+=vec3(1.,.65,.3)*pow(max(0.,sin(R.x*21.)),10.)*exp(-abs(R.y+.46)*11.);
        gl_FragColor=vec4(c,1.);
      }`,
  })
  // Keep each cap paired with its ball when revealing instances from the top.
  const ornaments=batch(group,new T.SphereGeometry(1,20,14),paint,balls.reverse())
  const hooks=batch(group,new T.CylinderGeometry(1,1,1,8),new T.MeshPhongMaterial({color:0xc88829}),caps.reverse())
  const heights=balls.map(([matrix])=>matrix.elements[13])
  group.revealBaubles=height=>{
    let count=0
    while(count<heights.length && heights[count]>=height) count++
    ornaments.count=hooks.count=count
  }
}

function loopGeometry() {
  const path=new T.CubicBezierCurve3(
    new T.Vector3(0,.045,0),new T.Vector3(.39,.55,-.06),
    new T.Vector3(.55,.05,.01),new T.Vector3(0,.04,0))
  const vertices=[]
  let previous
  for(let i=0;i<=24;i++){
    const t=i/24,p=path.getPoint(t), w=.065, tilt=.055*Math.sin(t*TAU)
    const pair=[[p.x,p.y+tilt,p.z-w],[p.x,p.y-tilt,p.z+w]]
    if(previous) vertices.push(...previous[0],...previous[1],...pair[1],...previous[0],...pair[1],...pair[0])
    previous=pair
  }
  const geo=geometry({position:[vertices,3]})
  geo.computeVertexNormals()
  return geo
}

function gifts(group) {
  const red=0xae071a, wine=0x82061a, gold=0xe8a034, ivory=0xeec993, green=0x095148
  const list=[
    [-3.62,1.16,1.19,.92,.19,red,gold], [-2.65,1.94,.82,.6,-.18,ivory,red],
    [-4.48,1.98,.62,.52,.28,gold,red], [-2.4,.7,.91,.92,.4,green,gold],
    [2.92,1.65,1.14,.91,-.27,gold,red], [4.09,1.07,1.03,.83,.31,wine,gold],
    [3.86,2.18,.59,.46,-.12,ivory,red], [1.95,2.53,.74,.51,.18,red,gold],
    [4.76,1.47,.54,.53,.25,red,ivory],[-1.66,2.35,.52,.46,.24,red,gold],
    [3.21,-2.3,.78,.69,.54,green,gold],[-2.6,-2.6,.98,.74,-.31,red,gold],
    [1.05,-3.4,.79,.84,.1,red,ivory],[-.07,-3.7,.86,.64,.35,gold,red],
  ]
  const boxes=[],bands=[],bows=[],shadows=[]
  for(const [x,z,w,h,angle,paper,ribbon] of list){
    const world=transform(x,0,z,w,1,w,angle)
    const block=(x,y,z,a,b,c)=>transform(x,y,z,a,b,c,0,world)
    boxes.push([block(0,h*.47,0,1,h*.94,.86),paper],[block(0,h*.86,0,1.055,h*.28,.915),paper])
    for(const [s,y,ht] of [[1,.36,.72],[1.056,.867,.285]]){
      bands.push([block(0,h*y,0,.136,h*ht,s*.876),ribbon],[block(0,h*y,0,s*1.011,h*ht,.136),ribbon])
    }
    for(const direction of [0,Math.PI])
      bows.push([transform(0,h,0,1,w,1,direction+.28,world),ribbon])
    bands.push([block(0,h+.05,0,.16,.13,.17),ribbon])
    shadows.push([block(0,.008,0,2,1,1.9)])
  }
  const foil=new T.MeshPhongMaterial({specular:0xffdfb4,shininess:47,side:T.DoubleSide})
  const box=new T.BoxGeometry(1,1,1)
  batch(group,box,new T.MeshPhongMaterial({shininess:34,specular:0x56371d}),boxes)
  batch(group,box,foil,bands)
  batch(group,loopGeometry(),foil,bows)
  batch(group,new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),new T.ShaderMaterial({
    transparent:true, depthWrite:false,
    vertexShader:`varying vec2 v; void main(){v=uv-.5; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 v; void main(){gl_FragColor=vec4(.012,.004,.003,.9*(1.-smoothstep(.17,.49,length(v))));}`,
  }),shadows)
}

export function decorations(){
  const group=new T.Group()
  baubles(group)
  const firstGift=group.children.length
  gifts(group)
  group.revealGifts=progress=>{
    for(let i=firstGift;i<group.children.length;i++){
      const part=group.children[i]
      part.visible=progress>0
      part.scale.y=progress
    }
  }
  return group
}
