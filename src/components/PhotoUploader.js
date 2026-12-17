import {captureDate,chronological} from '../storage/MemoryDate.js'
import { examples } from '../storage/album.js'
import { $ } from '../utils/helpers.js'
import { PAGE_SIZE } from '../scene/PhotoSystem.js'
import {prepareOrdered} from './Thumbnails.js'

export class PhotoUploader {
  photos=[]
  urls=new Map()
  page=0
  ready=false
  busy=false

  constructor(scene,viewer,toast,storage) {
    this.storage=storage
    this.scene=scene
    this.viewer=viewer
    this.toast=toast
    this.album=$('#album')
    this.input=$('#files')
    if(scene)scene.wish.onReveal=()=>this.revealFeatured()
    for(const button of document.querySelectorAll('[data-add]'))
      button.onclick=()=>this.input.click()
    this.input.onchange=()=>{
      const files=Array.from(this.input.files)
      this.input.value=''
      if(files.length) this.add(files)
    }
    $('#dateOrder').onclick=async()=>{
      if(this.busy)return
      if(!this.dated)await this.readOldDates()
      this.dated=!this.dated
      this.renderGrid()
    }
    $('#dateClear').onclick=()=>{$('#dateValue').value=''}
    $('#dateSave').onclick=()=>this.saveDate()
    $('#library').onclick=()=>this.album.showModal()
    $('#clear').onclick=()=>this.confirm()
    $('#confirmDelete').onclick=()=>this.remove(this.selected)
    $('#examples').onclick=()=>this.toggleExamples()
    document.addEventListener('dragover',e=>e.preventDefault())
    document.addEventListener('drop',e=>{
      e.preventDefault()
      if(!document.querySelector('dialog[open]') && e.dataTransfer.files.length)
        this.add(Array.from(e.dataTransfer.files))
    })
  }
  async readOldDates(){
    const old=this.photos.filter(p=>p.taken===undefined)
    if(!old.length||this.busy)return
    this.lock(true)
    try{
      for(const item of old){
        if(item.taken!==undefined)continue
        const file=await this.storage.original(item.id)
        if(file)item.taken=await this.storage.updateDate(item.id,await captureDate(file),true)
      }
    }catch{this.toast('部分旧照片无法读取日期，可手动补充。')}
    finally{this.lock(false)}
  }
  async saveDate(){
    const date=$('#dateValue')
    if(!date.reportValidity()||this.busy)return
    const item=this.editingDate
    this.lock(true)
    try{
      const taken=await this.storage.updateDate(item.id,date.value||null)
      if(taken===undefined)throw new Error()
      item.taken=taken
      this.renderGrid()
      $('#dateEditor').close()
    }catch{this.toast('日期未保存，请刷新相册后重试。')}
    finally{this.lock(false)}
  }
  get featured(){return this.photos.find(row=>row.id===this.featureId)}
  async feature(id){
    if(this.busy)return
    this.lock(true)
    try{
      const value=this.featureId===id?undefined:id
      await this.storage.set('featured',value)
      this.featureId=value
      for(const b of this.album.querySelectorAll('.feature'))this.markFeature(b)
      this.toast(value?'已设为主照片，轻点星星，等祝福结束后揭晓。':'已取消主照片')
    }catch{this.toast('主照片设置未保存，请重试')}
    finally{this.lock(false)}
  }
  markFeature(button){
    const on=Number(button.dataset.id)===this.featureId
    button.textContent=on?'★':'☆'
    button.title=on?'取消主照片':'设为主照片'
    button.setAttribute('aria-label',button.title)
    button.setAttribute('aria-pressed',String(on))
  }
  revealFeatured(){
    const {scene,viewer,featured}=this
    if(!featured||scene.capture||scene.nebula?.active||this.busy||document.querySelector('dialog[open]'))return
    viewer.show(featured,()=>{
      const {camera,tree,renderer}=scene,canvas=renderer.domElement
      const p=tree.star.position.clone().project(camera)
      return {x:(1+p.x)*canvas.clientWidth/2,y:(1-p.y)*canvas.clientHeight/2,width:38,rotation:0}
    })
  }
  get current(){ return this.photos.length ? this.photos : this.showDemo ? examples : [] }

  register({thumb,...row}){
    if(!this.urls.has(row.assetId)) this.urls.set(row.assetId,URL.createObjectURL(thumb))
    return {...row,url:this.urls.get(row.assetId)}
  }

  releaseUnused(){
    const active=new Set(this.photos.map(photo=>photo.assetId))
    for(const [key,url] of this.urls){
      if(active.has(key)) continue
      URL.revokeObjectURL(url)
      this.urls.delete(key)
    }
  }

  async sync(){
    const ids=await this.storage.ids()
    if(this.photos.length===ids.length&&ids.every((id,i)=>this.photos[i].id===id))return false
    const rows=await this.storage.list()
    this.photos=rows.reverse().map(row=>this.register(row))
    this.releaseUnused()
    this.showDemo=false
    await this.refresh()
    return true
  }
  async init(album) {
    try {
      const [data,showDemo]=await album
      this.featureId=await this.storage.get('featured')
      this.photos=data.reverse().map(row=>this.register(row))
      this.showDemo=showDemo ?? true
      this.ready=true
    } catch(error) {
      this.showDemo=true
      $('#storageInfo').textContent='本地存储不可用，请允许网站存储并刷新后再添加照片。'
      this.toast(error.name==='Error' ? error.message : 'IndexedDB 不可用，无法保存照片。请允许网站存储后刷新。',8000)
    }
    await this.refresh()
  }

  lock(value) {
    this.busy=value
    for(const button of document.querySelectorAll('[data-add],#clear,#confirmDelete,#examples,.remove,.feature,.dateLabel,#dateOrder,#dateSave'))
      button.disabled=value || !this.ready
    $('#clear').disabled=value || !this.photos.length || !this.ready
  }
  async refresh(){
    this.page=Math.min(this.page, Math.max(0,Math.ceil(this.photos.length/PAGE_SIZE)-1))
    const items=this.current.slice(this.page*PAGE_SIZE,(this.page+1)*PAGE_SIZE)
    $('#count').textContent=this.photos.length
    $('#albumCount').textContent=this.photos.length+' 张照片'
    $('#empty').hidden=this.photos.length>0
    $('#examples').textContent=this.showDemo ? '隐藏示例照片' : '显示示例照片'
    $('#examples').hidden=!this.ready
    this.renderGrid()
    await this.showGroup(items)
    this.lock(this.busy)
  }
  renderGrid(){
    const order=$('#dateOrder')
    order.hidden=!this.photos.length
    order.textContent=this.dated?'按时间浏览中 · 恢复原顺序':'按拍摄日期浏览'
    order.setAttribute('aria-pressed',String(!!this.dated))
    const grid=$('#grid')
    grid.replaceChildren()
    const rows=this.dated?chronological(this.photos):this.photos
    for(const [i,item] of rows.entries()){
      if(!this.dated&&this.photos.length>PAGE_SIZE && i%PAGE_SIZE===0){
        const page=i/PAGE_SIZE
        const btn=document.createElement('button')
        btn.className='page'
        btn.textContent='第 '+(page+1)+' 组  ·  '+(page===this.page ? '正在树上展示' : '在树上展示这组')
        btn.onclick=()=>{
          this.page=page
          this.refresh()
          this.scene?.reset()
          this.album.close()
        }
        grid.append(btn)
      }
      const card=$('#tile').content.cloneNode(true)
      const img=card.querySelector('img')
      img.src=item.url
      img.alt=item.name
      const preview=card.querySelector('.preview')
      const when=item.uploadedAt ? new Date(item.uploadedAt).toLocaleString('zh-CN') : '未知'
      preview.title=item.name+' · 导入时间 '+when
      preview.onclick=()=>this.viewer.show(item,()=>{
        const r=preview.getBoundingClientRect()
        return {x:r.left+r.width/2,y:r.top+r.height/2,width:r.width,rotation:0}
      })
      const button=document.createElement('button')
      button.className='feature'
      button.dataset.id=item.id
      this.markFeature(button)
      button.onclick=()=>this.feature(item.id)
      card.querySelector('.tile').append(button)
      card.querySelector('.remove').onclick=()=>this.confirm(item)
      const wrap=document.createElement('div')
      const date=document.createElement('button')
      date.className='dateLabel'
      date.textContent=item.taken||'未设日期'
      date.title='修改拍摄日期'
      date.onclick=()=>{
        this.editingDate=item
        $('#dateValue').value=item.taken||''
        $('#dateEditor').showModal()
      }
      wrap.append(card,date)
      grid.append(wrap)
    }
  }
  async showGroup(items){
    if(this.scene){
      const display=this.scene.photos.display(items)
      if(items[0]?.demo){
        // Keep uploads and the album available during downloads.
        display.then(failed=>{
          if(failed) this.toast('部分示例照片加载失败，仍可添加自己的照片')
        })
      }else if(await display) this.toast('部分照片无法显示，请重新添加')
    }
  }

  async toggleExamples(){
    if(!this.ready || this.busy) return
    this.lock(true)
    try {
      await this.storage.examples(!this.showDemo)
      this.showDemo=!this.showDemo
      await this.refresh()
      this.scene?.reset()
      this.album.close()
    } catch { this.toast('未能保存示例设置，请刷新重试') }
    finally { this.lock(false) }
  }

  async add(files){
    if(!this.ready || this.busy) return
    this.lock(true)
    let count=0,error=''
    const progress=$('#progress')
    const task=this.task=new AbortController()
    const stop=$('#cancelImport')
    stop.hidden=false
    stop.onclick=()=>task.abort()
    if(this.album.open) this.album.close()
    try{
      await prepareOrdered(files,task.signal,async({file,thumb,error:failure})=>{
        try{
          if(failure) throw failure
          const row=await this.storage.add(file,async()=>thumb,task.signal)
          this.photos.unshift(this.register(row))
          count++
          $('#count').textContent=this.photos.length
        }catch(err){
          if(err.name==='QuotaExceededError') throw err
          error=err.name==='Error'?err.message:'保存失败，请检查浏览器存储权限'
        }
      },(i,n)=>{progress.textContent='正在保存 '+(i+1)+' / '+n})
    }catch(e){
      error=task.signal.aborted?'已取消':e.name==='QuotaExceededError'?'本地空间不足，请清理后重试':'保存失败，请重试'
    }finally{
      this.task=null
      stop.hidden=true
      stop.onclick=null
      progress.textContent=''
    }
    try {
      if(count){
        this.showDemo=false
        this.page=0
        await this.refresh()
        this.album.close()
        this.scene?.reset()
      }
      this.toast(task.signal.aborted?'已取消，保留 '+count+' 张照片':error ? '成功 '+count+' 张，失败 '+(files.length-count)+' 张。'+error : '已保存 '+count+' 张照片',error?6000:2500)
    } finally { this.lock(false) }
  }

  confirm(item) {
    this.selected=item
    $('#confirmTitle').textContent=item ? '删除这张照片？' : '清空全部照片？'
    $('#confirmText').textContent=item ? '这张照片将从本地相册和圣诞树中移除。' :
      '将从此浏览器删除全部 '+this.photos.length+' 张照片，删除后无法恢复。'
    $('#confirm').showModal()
  }
  async remove(item) {
    if(this.busy) return
    this.lock(true)
    try{
      if(item){
        await this.storage.remove(item.id)
        this.photos=this.photos.filter(photo=>photo!==item)
      }else{
        await this.storage.clear()
        this.photos=[]
      }
      if(!this.featured)this.featureId=undefined
      this.selected=null
      this.releaseUnused()
      this.showDemo=false
      $('#confirm').close()
      await this.refresh()
      this.toast(item ? '照片已删除' : '相册已清空')
    }catch{this.toast('删除失败，请检查本地存储并重试')}
    finally{this.lock(false)}
  }
  dispose(){
    this.photos=[]
    this.releaseUnused()
    this.task?.abort()
    this.storage.close()
  }
}
