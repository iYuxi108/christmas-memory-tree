import {Vector3} from 'three'

// Round-robin buckets preserve full azimuth and tier coverage in every prefix.
// Attribute tuples move as one; we never permute live GPU buffers.
export function balance(data,n,bucket){
  const bins=new Map()
  for(let i=0;i<n;i++){
    const k=bucket(i)
    if(!bins.has(k)) bins.set(k,[])
    bins.get(k).push(i)
  }
  const order=[]
  for(let round=0;order.length<n;round++){
    for(const bin of bins.values()) if(round<bin.length) order.push(bin[round])
  }
  for(const a of Object.values(data)){
    if(!Array.isArray(a)) continue
    const copy=a.slice(0,n*3)
    order.forEach((i,k)=>{ for(let c=0;c<3;c++) a[3*k+c]=copy[3*i+c] })
  }
}

// The larger range remains live until the outgoing tail is fully transparent.
// Finish a pending transition before accepting a new one to avoid alpha pops.
export class Density {
  constructor(object,low,mid){
    const {geometry,material}=object
    const n=geometry.attributes.position.count
    this.counts=[Math.floor(n*low),Math.floor(n*mid),n]
    this.geometry=geometry
    this.range=new Vector3(n,n,1)
    material.uniforms={...material.uniforms,tail:{value:this.range}}
    this.from=this.to=n
    this.progress=1
    geometry.setDrawRange(0,n)
  }
  update(level,dt,locked=false,instant=false){
    if(locked) return
    if(instant || this.progress===1){
      this.from=this.to
      this.to=this.counts[level]
      if(!instant && this.from===this.to) return
      this.progress=instant?1:0
    }
    this.progress=Math.min(1,this.progress+dt/.65)
    const lo=Math.min(this.from,this.to),hi=Math.max(this.from,this.to)
    const t=this.progress**2*(3-2*this.progress)
    this.range.set(lo,hi,this.to>this.from?t:1-t)
    this.geometry.setDrawRange(0,this.progress===1?this.to:hi)
  }
}
export const fadeTail=`
  if(float(gl_VertexID)>=tail.x && float(gl_VertexID)<tail.y) opacity*=tail.z;
`
