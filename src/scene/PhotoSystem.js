import * as T from 'three'
import { slots,prints,anchors } from './BranchLayout.js'
import { clamp, disposeTree, loadImage, squareCrop } from '../utils/helpers.js'

// Each half of the tree has nine staggered hanging points, ordered by prominence.
// Entries are [angle around trunk, elevation, width, roll].
export const PAGE_SIZE=slots.length*2

function printTexture(img) {
  const sheet=document.createElement('canvas')
  sheet.width=448
  sheet.height=584
  const ctx=sheet.getContext('2d')
  ctx.shadowColor='rgba(16,5,1,.85)'
  ctx.shadowBlur=21
  ctx.shadowOffsetY=11
  const paper=ctx.createLinearGradient(0,77,112,536)
  paper.addColorStop(0,'#fff1dc')
  paper.addColorStop(.4,'#fffaf0')
  paper.addColorStop(1,'#f4e8d8')
  ctx.fillStyle=paper
  ctx.fillRect(24,79,400,452)
  ctx.shadowColor='transparent'
  ctx.fillStyle='#3e241a'
  ctx.fillRect(46,102,356,356)
  squareCrop(ctx,img,48,104,352)
  ctx.translate(225,77)
  ctx.rotate(-.085)
  const wood=ctx.createLinearGradient(-13,0,13,0)
  wood.addColorStop(0,'#713009')
  wood.addColorStop(.24,'#ffd995')
  wood.addColorStop(.84,'#d28a3d')
  wood.addColorStop(1,'#854313')
  ctx.fillStyle=wood
  ctx.shadowColor='#502814'
  ctx.shadowBlur=4
  ctx.shadowOffsetY=4
  ctx.fillRect(-13,-40,26,74)
  ctx.fillStyle='#815734'
  ctx.fillRect(-13,-12,26,5)
  const texture=new T.CanvasTexture(sheet)
  texture.colorSpace=T.SRGBColorSpace
  texture.anisotropy=4
  return texture
}

export class PhotoSystem extends T.Group {
  ray=new T.Raycaster()
  mouse=new T.Vector2()
  revision=0
  hover=null
  arrival=1
  visibility=1

  threads=new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({
    color:new T.Color(1.45,.77,.25),transparent:true,opacity:.94,depthWrite:false
  }))
  end=new T.Vector3()
  constructor(){
    super()
    const attr=new T.BufferAttribute(new Float32Array(PAGE_SIZE*6),3).setUsage(T.DynamicDrawUsage)
    this.threads.geometry.setAttribute('position',attr)
    this.threads.geometry.setDrawRange(0,0)
    this.threads.frustumCulled=false
    this.threads.renderOrder=5
  }
  async display(items) {
    const revision=++this.revision
    this.hover=null
    disposeTree(this)
    // All cards in this batch end their lifetime together. disposeTree releases
    // each shared geometry and texture once, while opacity stays per card.
    const textures=new Map()
    let plane
    const addCard=async (item,i)=>{
      if(!textures.has(item.url)){
        const priority=item.demo ? (i<3 ? 'high' : 'low') : 'auto'
        textures.set(item.url,loadImage(item.url,priority).then(img=>
          revision===this.revision ? printTexture(img) : null))
      }
      const map=await textures.get(item.url)
      if(revision!==this.revision) return
      const {angle:azimuth,x,y,z,w,roll}=prints[i]
      plane??=new T.PlaneGeometry(1.12,1.46)
      const card=new T.Mesh(plane,
        new T.MeshBasicMaterial({map,alphaTest:.08,transparent:true,side:T.DoubleSide,forceSinglePass:true}))
      card.renderOrder=6
      card.position.set(x,y,z)
      // Preserve each print's gentle swing when deleting or changing groups.
      const speed=1.03+.39*((item.id*.618034)%1)
      const amplitude=.78+.42*((item.id*.414214)%1)
      const phase=(item.id*4.72)%(2*Math.PI)
      const fadeStart=item.demo ? performance.now() : null
      card.userData={item,azimuth,roll,w,x,y,z,speed,amplitude,phase,fadeStart,slot:i%slots.length,anchor:anchors[i]}
      if(this.arrival<1) card.material.opacity=0
      card.scale.setScalar(w)
      this.add(card)
    }
    // Three independent downloads. A slow or broken image never blocks its neighbors.
    let next=0,failed=0
    const count=Math.min(items.length,PAGE_SIZE)
    const worker=async ()=>{
      while(next<count && revision===this.revision){
        const i=next++
        try { await addCard(items[i],i) }
        catch(error){
          if(revision===this.revision){
            failed++
            console.warn('照片加载失败',error)
          }
        }
      }
    }
    const limit=items[0]?.demo ? Math.min(3,count) : count
    await Promise.all(Array.from({length:limit},worker))
    return revision===this.revision ? failed : 0
  }
  update(t,angle,elevation,dt,foliage){
    const attr=this.threads.geometry.attributes.position
    let n=0
    const now=performance.now()
    for(const frame of this.children) {
      const {azimuth,roll,w,y,speed,amplitude,phase}=frame.userData
      frame.position.x=frame.userData.x
      frame.position.z=frame.userData.z
      if(frame.userData.item.id===this.excludeId){frame.visible=false;continue}
      const delta=Math.atan2(Math.sin(azimuth-angle),Math.cos(azimuth-angle))
      frame.material.opacity=1-T.MathUtils.smoothstep(Math.abs(delta),1.34,1.86)
      if(frame.userData.fadeStart!==null){
        const age=now-frame.userData.fadeStart
        frame.material.opacity*=T.MathUtils.smoothstep(age,0,300)
        if(age>=300) frame.userData.fadeStart=null
      }
      const start=frame.userData.slot*.085
      const arrival=T.MathUtils.smoothstep(this.arrival,start,start+.32)
      frame.material.opacity*=arrival*this.visibility
      // Upload decoded textures during the intro, even before the first print appears.
      frame.visible=this.arrival<1 || frame.material.opacity>.08
      if(!frame.visible) continue
      const swing=t*speed+phase
      frame.rotation.set(-elevation+.052*amplitude*Math.cos(swing),angle+delta*.36,roll+.038*amplitude*Math.sin(swing),'YXZ')
      frame.position.y=y+.027*amplitude*Math.sin(.81*swing)+.36*(1-arrival)
      const target=w*(frame===this.hover ? 1.085:1)
      frame.scale.setScalar(T.MathUtils.damp(frame.scale.x,target,13,dt))
      if(frame.material.opacity>.19){
        this.end.copy(frame.userData.anchor)
        if(foliage) this.end.multiply(foliage.scale).applyQuaternion(foliage.quaternion)
        attr.setXYZ(n++,this.end.x,this.end.y,this.end.z)
        this.end.set(0,.625,0).multiply(frame.scale).applyQuaternion(frame.quaternion).add(frame.position)
        attr.setXYZ(n++,this.end.x,this.end.y,this.end.z)
      }
    }
    attr.needsUpdate=true
    this.threads.geometry.setDrawRange(0,n)
    this.threads.visible=n>0
  }
  pick(x,y,camera,canvas){
    if(!this.visible||this.nebulaActive)return null
    const rect=canvas.getBoundingClientRect()
    this.mouse.set((x-rect.left)/rect.width*2-1,1-(y-rect.top)/rect.height*2)
    this.ray.setFromCamera(this.mouse,camera)
    for(const hit of this.ray.intersectObjects(this.children,false)){
      if(hit.object.visible && hit.object.material.opacity>.25 && Math.abs(hit.uv.x-.5)<.46 && Math.abs(hit.uv.y-.5)<.4) return hit.object
    }
    return null
  }
  origin(card,camera,canvas){
    const p=card.position.clone().project(camera)
    const height=canvas.clientHeight
    const depth=card.position.clone().applyMatrix4(camera.matrixWorldInverse).z
    return {
      x:clamp((1+p.x)*.5,0,1)*canvas.clientWidth, y:(1-p.y)*height*.5,
      width:card.scale.x*height*camera.projectionMatrix.elements[5]/(-2*depth),
      rotation:-card.rotation.z
    }
  }
  dispose(){
    this.revision++
    this.hover=null
    disposeTree(this)
  }
}
