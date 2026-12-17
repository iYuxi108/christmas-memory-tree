import {MathUtils} from 'three'
import {NebulaNavigation} from './NebulaNavigation.js'
import {NebulaCloud} from './NebulaCloud.js'
import {NebulaMemories} from './NebulaMemories.js'
import {passage,passageSeconds} from './NebulaTransition.js'
import {$,loadImage} from '../utils/helpers.js'

const duration={gather:.86,disperse:.55}
export class MemoryNebula{
  amount=0
  progress=1
  active=false
  target=0
  sequence=0
  phase=''
  collect=0
  navigation=new NebulaNavigation()
  constructor(scene,viewer,toast,uploader){
    this.scene=scene
    this.viewer=viewer
    this.toast=toast
    this.uploader=uploader
    this.button=$('#nebulaPick')
    const signal=scene.abort.signal
    $('#nebulaOpen').onclick=()=>this.open()
    this.button.onclick=()=>this.pick()
    $('#nebulaExit').onclick=()=>this.close()
    viewer.dialog.addEventListener('close',()=>{
      if(this.phase==='viewer')this.disperse()
    },{signal})
    signal.addEventListener('abort',()=>this.cancelDraw(),{once:true})
    document.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&this.active&&!viewer.item&&!document.querySelector('dialog[open]')){
        if(this.phase)this.disperse()
        else this.close()
      }
    },{signal})
  }
  get state(){
    if(!this.active)return 'tree'
    if(this.phase==='viewer')return 'focus'
    if(this.phase)return this.phase
    if(!this.target)return 'return'
    return this.amount<1?'opening':'nebula'
  }
  get canNavigate(){return !!this.target&&!this.phase&&this.active&&this.progress===1}
  get passing(){return this.active&&this.progress<1}
  controls(){
    this.button.disabled=this.passing||!!this.phase
    $('#nebulaExit').disabled=this.passing||!!this.viewer.item
    $('#nebulaBar').setAttribute('aria-busy',String(this.passing))
  }
  readyToDraw(){
    this.say(this.rows?.length?'照片已化为星点，抽一张看看。':'还没有照片，聚树后可添加。')
    this.button.focus({preventScroll:true})
  }
  say(text){$('#nebulaStatus').textContent=text}
  open(){
    const {wish,controls,photos,capture,intro}=this.scene
    if(this.active||capture||this.viewer.item||this.scene.lost)return
    intro?.skip();wish.finish()
    $('#studio').close();$('#album').close()
    controls.pointers.clear()
    this.cloud??=new NebulaCloud(this.scene.tree.foliage, this.scene.tree.particles.geometry,
      this.navigation,this.scene.uniforms.nebulaJourney)
    this.memories??=new NebulaMemories(this.navigation)
    if(!this.cloud.parent)this.scene.scene.add(this.cloud,this.memories)
    this.navigation.reset()
    this.active=true
    this.target=1
    this.progress=0
    photos.hover=null
    photos.nebulaActive=true
    photos.threads.visible=false
    $('#nebulaBar').hidden=false
    document.body.classList.add('inNebula')
    this.controls()
    this.newRows()
    this.say('星光正从树梢散开…')
  }
  newRows(){
    this.rows=this.uploader.current
    this.memories.clear()
    this.memories.populate(this.rows)
    if(this.canNavigate)this.readyToDraw()
  }
  async pick(){
    if(!this.canNavigate||this.viewer.item||this.uploader.busy)return
    const seq=++this.sequence
    const current=()=>this.target&&seq===this.sequence
    this.phase='loading'
    this.controls()
    this.say('正在从星点中抽取…')
    let found
    try{
      if(this.uploader.ready)await this.uploader.sync()
      if(!current())return
      if(this.rows!==this.uploader.current){
        this.newRows()
        this.say('正在从星点中抽取…')
      }
      const rows=this.rows.filter(item=>!this.unreadable?.has(item.url))
      const pool=rows.slice()
      // All rows are eligible, not just the display group or thumbnail sample.
      while(pool.length){
        const avail=pool.length>1?pool.filter(row=>row.id!==this.last):pool
        const item=avail[Math.floor(Math.random()*avail.length)]
        if(!item)break
        pool.splice(pool.indexOf(item),1)
        let owned=false,url
        try{
          if(!item.demo){
            const blob=await this.uploader.storage.original(item.id)
            if(!current())return
            if(!blob)continue
            url=URL.createObjectURL(blob);owned=true
          }else url=item.url
          const image=await loadImage(url)
          if(!current())return
          this.memories.select(item,image,this.scene.adaptive.level)
          found={item,url,owned,image}
          this.selection=found
          this.phase='gather'
          this.hold=0
          this.say('星点正在聚成照片…')
          if(this.scene.wish.reduced.matches)this.reveal()
          return
        }catch{
          if(current())(this.unreadable??=new Set()).add(item.url)
        }finally{if(owned&&!found)URL.revokeObjectURL(url)}
      }
      if(current()){
        this.toast(this.rows.length?'暂时没有可打开的原图，请检查相册。':'还没有照片，聚树后可添加。')
        this.cancelDraw()
      }
    }catch{
      if(current()){this.toast('暂时无法读取本机相册，请重试。');this.cancelDraw()}
    }
  }
  reveal(){
    if(this.phase!=='gather'||!this.selection)return
    const {item,image,url,owned}=this.selection
    this.last=item.id
    this.selection=null
    this.phase='viewer'
    const frame=()=>{
      const c=this.scene.renderer.domElement
      const aspect=c.clientWidth/c.clientHeight
      const ratio=MathUtils.clamp(image.naturalWidth/image.naturalHeight,1/3,3)
      const sy=Math.min(.65,.76*aspect/ratio)
      return {x:c.clientWidth/2,y:c.clientHeight*.478,width:Math.min(.76,sy*ratio/aspect)*c.clientWidth,rotation:0}
    }
    this.viewer.show(item,frame,{image,url,owned}).then(ok=>{
      if(!ok){
        if(owned)URL.revokeObjectURL(url)
        if(this.phase==='viewer')this.disperse()
      }
    })
  }
  disperse(){
    this.sequence++
    this.release()
    if(this.collect>0&&!this.scene.wish.reduced.matches){
      this.phase='disperse'
      this.say('照片正在散回星云…')
    }else this.cancelDraw()
  }
  release(){
    const pending=this.selection
    if(pending?.owned)URL.revokeObjectURL(pending.url)
    this.selection=null
  }
  cancelDraw(){
    this.sequence++
    this.release()
    this.phase=''
    this.collect=0
    this.memories?.clearDraw()
    this.controls()
    if(this.canNavigate)this.readyToDraw()
  }
  close(){
    if(!this.target||this.passing||this.viewer.item)return
    this.target=0
    this.progress=0
    this.navigation.end(0,true)
    this.scene.controls.pointers.clear()
    this.cancelDraw()
    this.memories.freeze()
    this.say('星光正从树脚聚拢…')
    this.scene.photos.hover=null
  }
  update(dt){
    if(!this.active)return
    const {tree,decor,uniforms,photos,wish,camera,snow,worldDecor}=this.scene
    const still=wish.reduced.matches,level=this.scene.adaptive.level,out=!!this.target
    const wasPassing=this.passing
    const seconds=out?(still?passageSeconds.quietOut:passageSeconds.out):
      (still?passageSeconds.quietBack:passageSeconds.back)
    const p=this.progress=Math.min(1,this.progress+dt/seconds)
    this.amount=out?p:1-p
    const cue=passage(out,p,still)
    this.navigation.update(dt,still,this.canNavigate)
    const time=this.navigation.autoClock
    uniforms.nebula.value.set(cue.space,time)
    uniforms.nebulaJourney.value.set(p,still||p===1?0:out?1:-1,level===0?.68:1)
    uniforms.dissolve.value=cue.space
    if(wasPassing){
      tree.foliage.reveal(cue.wood,!out)
      tree.ribbon.reveal(cue.ribbon,!out)
      tree.star.scale.setScalar(cue.star)
      uniforms.starGlow.value=cue.glow
      decor.scatter(cue.baubles,cue.gifts,out,still)
    }
    tree.visible=out?p<1:true
    snow.visible=worldDecor.floor.visible=worldDecor.sparks.visible=cue.space<.999
    worldDecor.flare.visible=cue.glow>0
    decor.visible=Math.min(cue.baubles,cue.gifts)<1
    this.cloud.pose(cue.cloud,cue.sky,time,level,uniforms.height.value)
    photos.visible=cue.photo>.001
    if(p<1||out)photos.threads.visible=false
    if(photos.visible&&cue.photo<1)for(const card of photos.children)card.material.opacity*=cue.photo
    if(this.phase==='gather'){
      this.collect=Math.min(1,this.collect+(still?1:dt/duration.gather))
      if(this.collect===1){
        this.hold+=dt
        if(still||this.hold>.14)this.reveal()
      }
    }else if(this.phase==='disperse'){
      this.collect=Math.max(0,this.collect-(still?1:dt/duration.disperse))
      if(!this.collect)this.cancelDraw()
    }
    if(this.target&&!this.phase&&this.rows!==this.uploader.current)this.newRows()
    this.memories.pose(cue.orbs,time,level,uniforms.height.value,camera.aspect,this.collect)
    if(p===1&&wasPassing){
      this.controls()
      if(out)this.readyToDraw()
    }
    if(p===1&&!out){
      this.memories.clear()
      this.active=false
      photos.nebulaActive=false
      this.last=null
      this.unreadable=null
      $('#nebulaBar').hidden=true
      document.body.classList.remove('inNebula')
      $('#library').focus({preventScroll:true})
    }
  }
}
