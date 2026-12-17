import {Euler,Matrix3,Matrix4,MathUtils,Vector3} from 'three'

const tau=Math.PI*2,pole=1.05
export class NebulaNavigation {
  rotation=new Matrix3()
  drift=new Vector3()
  euler=new Euler(0,0,0,'YXZ')
  transform=new Matrix4()
  reset(){
    this.yaw=this.pitch=this.autoYaw=this.autoClock=this.speed=this.vx=this.vy=0
    this.lens=1
    this.dragging=false
    this.rest=0
    this.last=0
    this.update(0,true,false)
  }
  begin(now){
    this.dragging=true
    this.vx=this.vy=0
    this.last=now
    this.rest=.78
    this.speed=0
  }
  move(dx,dy,width,height,now,still){
    const turn=dx*5.65/Math.max(240,width)
    const climb=dy*2.45/Math.max(310,height)
    const dt=MathUtils.clamp((now-this.last)/1000,.008,.060)
    this.yaw+=turn
    this.pitch=MathUtils.clamp(this.pitch+climb,-pole,pole)
    this.last=now
    if(still){this.vx=this.vy=0;return}
    this.vx=MathUtils.lerp(this.vx,MathUtils.clamp(turn/dt,-5,5),.44)
    this.vy=MathUtils.lerp(this.vy,MathUtils.clamp(climb/dt,-2.6,2.6),.44)
  }
  end(now,cancel=false){
    if(!this.dragging)return
    this.dragging=false
    this.rest=.78
    if(cancel||now-this.last>90)this.vx=this.vy=0
  }
  zoom(scale){
    this.lens=MathUtils.clamp(this.lens*scale,.87,1.3)
    this.vx=this.vy=this.speed=0
    this.rest=.78
  }
  update(dt,still,idle){
    this.rest=Math.max(0,this.rest-dt)
    if(still||!idle){this.vx=this.vy=this.speed=0}
    else if(!this.dragging){
      this.yaw+=this.vx*dt
      this.pitch=MathUtils.clamp(this.pitch+this.vy*dt,-pole,pole)
      this.vx*=Math.exp(-dt*5.7)
      this.vy*=Math.exp(-dt*6.4)
      if(Math.abs(this.vx)+Math.abs(this.vy)<.009)this.vx=this.vy=0
      this.speed=MathUtils.damp(this.speed,!this.rest&&!this.vx&&!this.vy?1:0,1.7,dt)
      this.autoClock+=dt*this.speed
      this.autoYaw+=.064*dt*this.speed
    }
    const angle=MathUtils.euclideanModulo(this.yaw+this.autoYaw,tau)
    const pitch=MathUtils.clamp(this.pitch+.028*Math.sin(this.autoClock*.29),-1.10,1.10)
    this.euler.set(pitch,angle,0,'YXZ')
    this.transform.makeRotationFromEuler(this.euler)
    this.rotation.setFromMatrix4(this.transform)
    // A small viewpoint translation adds stronger parallax to nearer particles.
    this.drift.set(.76*Math.sin(angle),.46*Math.sin(pitch),.57*(1-Math.cos(angle)))
  }
}
