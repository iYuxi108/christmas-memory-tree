import {blendPrint,effectiveMode,transitionSeconds} from '../scene/PrintTransition.js'
import {chronological} from '../storage/MemoryDate.js'
import {$} from '../utils/helpers.js'
import {PAGE_SIZE} from '../scene/PhotoSystem.js'
import {prints} from '../scene/BranchLayout.js'
import {letters} from './WishEditor.js'

const limit=36
const clip=text=>letters(text,limit).join('')
const itemFor=(rows,id)=>rows.find(row=>row.id===id)
const label=(text,handler,disabled=false)=>{
  const button=document.createElement('button')
  button.type='button'
  button.textContent=text
  button.disabled=disabled
  button.onclick=handler
  return button
}
const thumb=photo=>{
  const img=document.createElement('img')
  img.loading='lazy';img.src=photo.url;img.alt=photo.name
  return img
}

// Remap each stable ID after a deletion or import, never serialize scene objects.
export function timeline(entries,photos){
  const seen=new Set()
  const shots=[]
  for(const entry of entries){
    const slot=photos.findIndex(p=>p.id===entry.id)
    if(slot<0||seen.has(entry.id))continue
    seen.add(entry.id)
    const {angle,y}=prints[slot%PAGE_SIZE]
    shots.push({id:entry.id,caption:clip(entry.caption),page:Math.floor(slot/PAGE_SIZE),
      camera:{angle,pitch:.075+(6.4-y)*.018,zoom:.945}})
    if(shots.length===6)break
  }
  return shots.map((shot,i)=>({...shot,start:12*i/shots.length,duration:12/shots.length}))
}

export class PhotoStory{
  shots=[]
  index=0
  paused=false
  loading=false
  epoch=0
  transition='cut'
  editor=$('#storyEditor')
  screen=$('#storyPlayer')
  constructor(uploader){
    this.uploader=uploader
    this.scene=uploader.scene
    this.storage=uploader.storage
    $('#storyChrono').onclick=async()=>{
      if(this.uploader.busy)return
      await this.uploader.readOldDates()
      this.shots=chronological(this.shots,s=>itemFor(this.uploader.photos,s.id))
      this.edit()
      this.status('已按日期从早到晚排列，未设日期在末尾。仍可逐张调整。')
    }
    $('#storyOpen').onclick=()=>this.open()
    $('#storySave').onclick=()=>this.save()
    $('#storyStart').onclick=()=>this.start()
    $('#storyPause').onclick=()=>{
      this.paused=!this.paused
      $('#storyPause').textContent=this.paused?'继续':'暂停'
      this.tick=performance.now()
    }
    $('#storyPrev').onclick=()=>this.move(-1)
    $('#storyNext').onclick=()=>this.move(1)
    $('#storyExit').onclick=()=>this.end()
    this.screen.oncancel=e=>{e.preventDefault();this.end()}
    document.addEventListener('visibilitychange',()=>{this.tick=performance.now()})
  }
  get plan(){return timeline(this.shots,this.uploader.photos)}
  status(message){$('#storyHint').textContent=message}
  async open(){
    if(!this.uploader.ready||this.uploader.busy)return this.uploader.toast('请先完成导入或检查本机存储。')
    try{
      await this.uploader.sync()
      const saved=await this.storage.get('story')
      this.transition=effectiveMode(saved?.transition,false,false)
      $('#storyTransition').value=this.transition
      const records=Array.isArray(saved?.shots)?saved.shots:[]
      this.shots=timeline(records,this.uploader.photos)
      this.status(this.shots.length!==records.length?'已跳过不在相册中的照片，请重新选择。':'')
      this.edit()
      this.editor.showModal()
    }catch{this.uploader.toast('暂时无法读取本机故事。')}
  }
  edit(){
    const list=$('#storyShots'),grid=$('#storyGrid')
    const n=this.shots.length
    $('#storyCount').textContent=n+' / 6'
    $('#storyStart').disabled=!this.scene||n<3
    $('#storyChrono').disabled=n<2
    $('#storySave').disabled=n<3
    $('#storyExport').disabled=!this.scene||n<3
    $('#storyEmpty').hidden=this.uploader.photos.length>=3
    grid.replaceChildren()
    list.replaceChildren()
    for(const [i,entry] of this.shots.entries()){
      const photo=itemFor(this.uploader.photos,entry.id)
      const row=document.createElement('div')
      const input=document.createElement('input')
      input.className='textField'
      input.setAttribute('aria-label','第 '+(i+1)+' 张说明')
      input.dir='auto'
      input.placeholder=(i+1)+' · 写一句话'
      input.value=entry.caption
      const update=()=>{entry.caption=input.value=clip(input.value)}
      input.oninput=e=>{if(!e.isComposing)update()}
      input.oncompositionend=update
      const up=label('↑',()=>{
        this.shots.splice(i-1,0,...this.shots.splice(i,1));this.edit()
      },!i)
      up.setAttribute('aria-label','上移')
      const down=label('↓',()=>{
        this.shots.splice(i+1,0,...this.shots.splice(i,1));this.edit()
      },i===n-1)
      down.setAttribute('aria-label','下移')
      const remove=label('×',()=>{this.shots.splice(i,1);this.edit()})
      remove.setAttribute('aria-label','移出故事')
      row.append(thumb(photo),input,up,down,remove);list.append(row)
    }
    for(const photo of this.uploader.photos){
      const i=this.shots.findIndex(e=>e.id===photo.id)
      const button=label('',()=>{
        if(i>=0)this.shots.splice(i,1)
        else if(this.shots.length<6)this.shots.push({id:photo.id,caption:''})
        this.status('');this.edit()
      },i<0&&n===6)
      button.dataset.id=photo.id
      button.setAttribute('aria-pressed',String(i>=0))
      button.append(thumb(photo))
      if(i>=0)button.dataset.order=i+1
      grid.append(button)
    }
  }
  async save(){
    try{
      await this.uploader.sync()
      const plan=this.plan
      if(plan.length!==this.shots.length){
        this.shots=plan;this.edit()
        this.status('已跳过失效照片，请确认后再保存。')
        return false
      }
      if(plan.length<3)return false
      this.transition=$('#storyTransition').value
      await this.storage.set('story',{version:1,shots:plan,transition:this.transition})
      this.status('故事已保存在本机。')
      return true
    }catch{this.status('未保存，请检查本机存储。');return false}
  }
  async start(){
    if(this.starting||this.screen.open||!this.scene)return
    this.starting=true
    const saved=await this.save()
    this.starting=false
    if(!saved||!this.editor.open)return
    this.scene.intro?.skip()
    this.scene.wish.finish()
    this.before={view:this.scene.controls.bookmark(),page:this.uploader.page}
    this.scene.photos.hover=null
    this.editor.close();$('#studio').close();$('#album').close()
    this.screen.showModal();this.screen.dataset.playing='true'
    this.epoch++
    this.paused=false
    $('#storyPause').textContent='暂停'
    await this.go(0)
    if(this.screen.open)this.frame=requestAnimationFrame(this.advance)
  }
  advance=now=>{
    if(!this.screen.open)return
    const dt=Math.max(0,(now-this.tick)/1000)
    this.tick=now
    if(!this.loading&&!document.hidden){
      if(!this.paused){
        this.elapsed+=dt
        if(this.previous)this.blend()
      }
      if(this.elapsed>=this.duration){
        if(this.index===this.shots.length-1){this.end();return}
        this.go(this.index+1)
      }else if(now-this.lastCheck>850){
        this.lastCheck=now
        this.check()
      }
    }
    this.frame=requestAnimationFrame(this.advance)
  }
  async check(){
    try{
      const ids=await this.storage.ids()
      if(this.screen.open&&this.shots.some(s=>!ids.includes(s.id)))await this.go(this.index)
    }catch{this.end('暂时无法读取照片。')}
  }
  move(delta){
    const target=(this.pending??this.requested??this.index)+delta
    if(this.loading)this.pending=target
    else this.go(target)
  }
  clearBlend(){
    this.previous=null
    const c=$('#storyBlend')
    c.hidden=true
    c.width=c.height=0
  }
  blend(){
    if(this.elapsed>=transitionSeconds){this.clearBlend();return}
    const mode=effectiveMode(this.transition,this.scene.adaptive.level===0,this.scene.wish.reduced.matches)
    const c=$('#storyBlend')
    if(!c.width||c.hidden)c.width=c.height=592
    c.dataset.mode=mode
    const ctx=c.getContext('2d')
    ctx.clearRect(0,0,c.width,c.height)
    blendPrint(ctx,this.previous,this.current,72,72,448,mode,this.elapsed)
    c.hidden=false
  }
  async go(index){
    if(this.loading||!this.screen.open)return
    const epoch=this.epoch
    this.loading=true
    index=((index%this.shots.length)+this.shots.length)%this.shots.length
    this.requested=index
    const live=()=>this.screen.open&&epoch===this.epoch
    const id=this.shots[(index+this.shots.length)%this.shots.length].id
    const photo=$('#storyPhoto')
    if(!this.current)photo.hidden=true
    try{
      await this.uploader.sync()
      if(!live())return
      const valid=this.plan
      if(valid.length!==this.shots.length)this.uploader.toast('已跳过不在相册中的照片。')
      this.shots=valid
      if(valid.length<3){await this.end('故事不足 3 张，请重新选图。');return}
      const k=valid.findIndex(shot=>shot.id===id)
      this.index=k<0?Math.min(this.index,valid.length-1):k
      const shot=valid[this.index]
      if(shot.page!==this.uploader.page){
        this.uploader.page=shot.page
        await this.uploader.refresh()
      }
      if(!live())return
      const frame=this.scene.photos.children.find(card=>card.userData.item.id===shot.id)
      if(!frame)throw new Error('照片加载失败，请重新选图。')
      const item=frame.userData.item
      // Keep the last complete image visible until the incoming thumbnail decodes.
      const next=new Image()
      next.src=item.url
      await next.decode()
      if(!live()||this.pending!=null)return
      this.clearBlend()
      if(!this.paused&&this.transition!=='cut'&&this.current?.src!==next.src)this.previous=this.current
      this.current=next
      photo.src=next.src
      photo.alt=item.name
      this.scene.controls.cue(shot.camera,this.scene.wish.reduced.matches)
      this.scene.photos.hover=frame
      $('#storyCaption').textContent=shot.caption
      $('#storyPosition').textContent=(this.index+1)+' / '+valid.length
      photo.hidden=false
      this.duration=shot.duration
      this.elapsed=0
      if(this.previous)this.blend()
      this.tick=this.lastCheck=performance.now()
    }catch{if(live())await this.end('暂时无法显示照片，请检查相册。')}
    finally{
      if(live()){
        this.loading=false
        this.requested=null
        const target=this.pending
        this.pending=null
        if(target!=null)await this.go(target)
      }
    }
  }
  async end(reason){
    if(!this.screen.open)return
    this.epoch++
    this.pending=this.requested=this.current=null
    this.loading=false
    this.clearBlend()
    cancelAnimationFrame(this.frame)
    this.screen.close();delete this.screen.dataset.playing
    $('#storyPhoto').removeAttribute('src')
    this.scene.photos.hover=null
    this.scene.controls.restore(this.before.view)
    this.uploader.page=this.before.page
    await this.uploader.refresh()
    if(reason){
      this.shots=this.plan
      this.edit();this.status(reason)
      this.editor.showModal()
    }
  }
}
