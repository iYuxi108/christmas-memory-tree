import * as T from 'three'
import { geometry, random, TAU } from '../utils/helpers.js'
import { branches,free,nearest,radiusAt } from './BranchLayout.js'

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

// A branch ornament is a solid frost crystal, not a plane. Six gently
// bowed arms share one faceted geometry, including its thickness in side view.
function crystal(){
  const xyz=[],color=[]
  const face=(a,b,c,tint)=>{
    xyz.push(...a,...b,...c)
    for(let i=0;i<3;i++)color.push(...tint)
  }
  const beam=(start,end,width,height,ridge)=>{
    const axis=end.clone().sub(start).normalize()
    const side=new T.Vector3(-axis.y,axis.x,0).normalize()
    // The center jewel has a depth axis rather than following an arm.
    if(side.lengthSq()<.5)side.set(1,0,0)
    const top=axis.clone().cross(side).normalize(),rings=[]
    for(const [at,size] of [[0,.94],[.72,1],[1,.38]]){
      const center=start.clone().lerp(end,at),ring=[]
      for(let i=0;i<6;i++){
        const a=TAU*(i/6+.083)
        ring.push(center.clone().addScaledVector(side,width*size*Math.cos(a))
          .addScaledVector(top,height*size*Math.sin(a)).toArray())
      }
      rings.push(ring)
    }
    for(let r=0;r<2;r++)for(let i=0;i<6;i++){
      const a=rings[r],b=rings[r+1],j=(i+1)%6
      const warm=i===2||i===3
      const tint=warm?[.78,.60,.32]:ridge?[1,.92,.72]:[.91,.86,.70]
      face(a[i],a[j],b[i],tint)
      face(b[i],a[j],b[j],tint)
    }
    for(let i=1;i<5;i++){
      face(rings[0][0],rings[0][i+1],rings[0][i],[.62,.46,.26])
      face(rings[2][0],rings[2][i],rings[2][i+1],[1,.96,.84])
    }
  }
  const mount=new T.Vector3(0,0,-.224),crown=new T.Vector3(0,0,.36)
  beam(mount,crown,.235,.219,true)
  for(let i=0;i<6;i++){
    const a=TAU*(i/6+.25),bend=.063*Math.cos(i*1.78)
    const position=(radius,fork,z)=>new T.Vector3(
      radius*Math.cos(a)-fork*Math.sin(a),radius*Math.sin(a)+fork*Math.cos(a),z)
    beam(position(.085,0,.145),position(.985,0,bend-.076),.107,.166,true)
    for(const side of [-1,1]){
      beam(position(.43,0,.077),position(.754,side*.225,bend+.17*side),.069,.102,false)
    }
  }
  const geo=geometry({position:[xyz,3],color:[color,3]})
  geo.computeVertexNormals()
  return geo
}

function baubles(group) {
  const balls=[],caps=[],rng=random(921),beads=[],snow=[]
  const sockets=branches.filter(b=>b.tip.y<6.96 && b.tip.y>.84 && free(b,.13))
  const preferred=sockets.filter(b=>free(b,.18))
  const anchors=[[0,5.24],[-.47,3.64],[.08,2.78],[.42,1.41],[1.13,3.08],
    [-1.04,1.33],[-1.22,4.47],[1.4,5.43]]
  const used=new Set()
  for(const [i,[a,y]] of anchors.entries())for(const side of [0,Math.PI]){
    const b=nearest(preferred.filter(b=>!used.has(b)),a+side,y)
    used.add(b)
    const width=i<5?.267:.199
    const normal=new T.Vector3(b.tip.x,.29*Math.hypot(b.tip.x,b.tip.z),b.tip.z).normalize()
    // Set the center jewel into the branch tip. The six rounded arms lie
    // along the outward slope, with geometry both in and above the needles.
    const pos=b.tip.clone().addScaledVector(normal,.044)
    const facing=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),normal)
    const roll=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),(rng()-.5)*.62)
    snow.push([new T.Matrix4().compose(pos,facing.multiply(roll),new T.Vector3(width,width,width))])
  }
  for(const b of sockets){
    if(used.has(b)) continue
    const {x,y:h,z}=b.tip
    if(snow.some(([m])=>Math.hypot(m.elements[12]-x,m.elements[13]-h,m.elements[14]-z)<.46)) continue
    if(rng()<.52){
      const size=(.087+rng()*.086)*(1-h*.045)
      for(let j=0;j<(rng()<.18?2:1);j++){
        const s=j?.66*size:size, offset=.09+j*.025
        const dx=x+offset*Math.sin(b.angle)+j*.21*Math.cos(b.angle)
        const dz=z+offset*Math.cos(b.angle)-j*.21*Math.sin(b.angle)
        const y=h-j*.12
        balls.push([transform(dx,y,dz,s,s,s),j || rng()>.58?0xffbc37:0xd30616])
        caps.push([transform(dx,y+s,dz,s*.34,s*.45,s*.34)])
      }
    }else{
      for(let j=-2;j<=2;j++){
        const size=.022+.019*rng()
        beads.push([transform(x+.087*j*Math.cos(b.angle),h+.022*j*j,z-.087*j*Math.sin(b.angle),size,size,size)])
      }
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
  let level=2,cut=0
  const sets=[]
  const assemble=(geo,mat,data,extra=false)=>{
    data.sort(([a],[b])=>b.elements[13]-a.elements[13])
    const mesh=batch(group,geo,mat,data)
    const heights=data.map(([matrix])=>matrix.elements[13])
    sets.push({mesh,heights,extra})
    return mesh
  }
  assemble(new T.SphereGeometry(1,20,14),paint,balls)
  assemble(new T.CylinderGeometry(1,1,1,8),new T.MeshPhongMaterial({color:0xc88829}),caps)
  const shape=crystal(),metal=new T.MeshPhongMaterial({vertexColors:true,color:0xf3f9ff,
    shininess:58,emissive:0x9b917b,emissiveIntensity:.62,specular:0xfffaf0})
  group.crystals=assemble(shape,metal,snow.slice(0,10))
  group.secondary=assemble(shape,metal,snow.slice(10),true)
  group.beads=assemble(new T.IcosahedronGeometry(1,0),new T.MeshBasicMaterial({color:new T.Color(3.45,1.29,.17)}),beads,true)
  group.revealBaubles=height=>{
    cut=height
    for(const {mesh,heights,extra} of sets){
      const max=extra && !level?0:heights.length
      let count=0
      while(count<max && heights[count]>=height) count++
      mesh.count=count
    }
  }
  group.follow=foliage=>{
    for(const {mesh} of sets){
      mesh.scale.copy(foliage.scale)
      mesh.quaternion.copy(foliage.quaternion)
    }
  }
  group.setQuality=n=>{level=n;group.revealBaubles(cut)}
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
    [-3.56,1.26,1.19,1.08,.19,red,gold], [-2.65,1.94,.82,.6,-.18,ivory,red],
    [-4.48,1.98,.62,.52,.28,gold,red], [-2.4,.7,.91,.92,.4,green,gold],
    [2.92,1.65,1.14,.91,-.27,gold,red], [4.02,1.07,1.03,.99,.31,wine,gold],
    [3.86,2.18,.59,.46,-.12,ivory,red], [1.89,2.47,.74,.48,.18,red,gold],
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
  group.scatter=(baubles,gifts,out,quiet)=>{
    const spring=quiet?0:Math.sin(Math.PI*baubles)
    for(let i=0;i<group.children.length;i++){
      const part=group.children[i]
      if(i>=firstGift){
        // Gift boxes react later, dropping below the snow instead of flying.
        part.visible=gifts<1
        part.position.y=-1.18*gifts*gifts
        part.scale.y=1-.50*gifts*gifts
      }else{
        // Follow() restores the original hanging transform before every pose.
        part.visible=baubles<1
        const shrink=1-.81*baubles**2
        part.scale.x*=shrink*(1+.29*spring)
        part.scale.z*=shrink*(1+.21*spring)
        part.scale.y*=shrink
        part.rotateY(spring*(out?.22:-.18))
        part.position.y=(out?.43:.19)*spring+.06*baubles
      }
    }
  }
  group.revealGifts=progress=>{
    for(let i=firstGift;i<group.children.length;i++){
      const part=group.children[i]
      part.visible=progress>0
      part.scale.y=progress
    }
  }
  return group
}
