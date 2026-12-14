import { $, loadImage, readImage, squareCrop } from '../utils/helpers.js'
import { PhotoStorage } from '../storage/PhotoStorage.js'
import { PAGE_SIZE } from '../scene/PhotoSystem.js'

const MAX_BYTES=20*1024*1024
const formats=['image/jpeg','image/png','image/webp']

const blobFromCanvas=canvas=>new Promise((resolve,reject)=>{
  canvas.toBlob(blob=>blob ? resolve(blob) : reject(new Error('无法生成缩略图')),'image/jpeg',.92)
})

async function validate(file) {
  if(file.size>MAX_BYTES) throw new Error('每张照片不能超过 20 MB')
  if(!formats.includes(file.type) && (file.type || !/\.(jpe?g|webp|png)$/i.test(file.name)))
    throw new Error('仅支持 JPG、JPEG、PNG 和 WebP')
  const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer())
  const tag=String.fromCharCode(...bytes)
  if(!(bytes[0]===255 && bytes[1]===216 && bytes[2]===255) &&
     !tag.startsWith('\x89PNG\r\n\x1a\n') && !(tag.startsWith('RIFF') && tag.endsWith('WEBP')))
    throw new Error('照片格式不符或文件已损坏')
}

async function thumbnail(file) {
  const img=await readImage(file)
  if(img.width*img.height>50000000) throw new Error('照片超过 5000 万像素，请先缩小')
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=448
  const ctx=canvas.getContext('2d')
  ctx.fillStyle='#f8eddd'
  ctx.fillRect(0,0,448,448)
  squareCrop(ctx,img,0,0,448)
  return blobFromCanvas(canvas)
}

async function examplePhotos() {
  const grid=await loadImage(import.meta.env.BASE_URL+'images/memories.png')
  const size=Math.floor(grid.width/3)
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=size-4
  const ctx=canvas.getContext('2d')
  const photos=[]
  for(const id of [3,0,2,4,1,6,7,5,8]){
    ctx.drawImage(grid,(id%3)*size+2,Math.floor(id/3)*size+2,size-4,size-4,0,0,size-4,size-4)
    const thumb=await blobFromCanvas(canvas)
    photos.push({id,name:'示例照片',demo:true,thumb})
  }
  return photos.map(photo=>({...photo,url:URL.createObjectURL(photo.thumb)}))
}

export class PhotoUploader {
  storage=new PhotoStorage()
  photos=[]
  urls=new Map()
  examples=[]
  page=0
  ready=false
  busy=false

  constructor(scene,viewer,toast) {
    this.scene=scene
    this.viewer=viewer
    this.toast=toast
    this.album=$('#album')
    this.input=$('#files')
    for(const button of document.querySelectorAll('[data-add]'))
      button.onclick=()=>this.input.click()
    this.input.onchange=()=>{
      const files=Array.from(this.input.files)
      this.input.value=''
      if(files.length) this.add(files)
    }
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
  get current(){ return this.photos.length ? this.photos : this.showDemo ? this.examples : [] }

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

  releaseExamples(){
    for(const item of this.examples) URL.revokeObjectURL(item.url)
    this.examples=[]
  }

  async init() {
    try {
      await this.storage.open()
      const data=await this.storage.list()
      this.photos=data.reverse().map(row=>this.register(row))
      this.showDemo=await this.storage.useExamples() ?? true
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
    for(const button of document.querySelectorAll('[data-add],#clear,#confirmDelete,#examples,.remove'))
      button.disabled=value || !this.ready
    $('#clear').disabled=value || !this.photos.length || !this.ready
  }
  async refresh(){
    if(this.photos.length || !this.showDemo) this.releaseExamples()
    if(!this.photos.length && this.showDemo && !this.examples.length) {
      try { this.examples=await examplePhotos() }
      catch { this.toast('示例图片不可用，仍可添加自己的照片') }
    }
    this.page=Math.min(this.page, Math.max(0,Math.ceil(this.photos.length/PAGE_SIZE)-1))
    const items=this.current.slice(this.page*PAGE_SIZE,(this.page+1)*PAGE_SIZE)
    $('#count').textContent=this.photos.length
    $('#albumCount').textContent=this.photos.length+' 张照片'
    $('#empty').hidden=this.photos.length>0
    $('#examples').textContent=this.showDemo ? '隐藏示例照片' : '显示示例照片'
    $('#examples').hidden=!this.ready
    const grid=$('#grid')
    grid.replaceChildren()
    for(const [i,item] of this.photos.entries()){
      if(this.photos.length>PAGE_SIZE && i%PAGE_SIZE===0){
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
      card.querySelector('.remove').onclick=()=>this.confirm(item)
      grid.append(card)
    }
    if(this.scene && await this.scene.photos.display(items)) this.toast('部分照片无法显示，请重新添加')
    this.lock(this.busy)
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
    let count=0, error=''
    const progress=$('#progress')
    for(const [i,file] of files.entries()){
      progress.textContent='正在保存 '+(i+1)+' / '+files.length
      try {
        await validate(file)
        const row=await this.storage.add(file,thumbnail)
        this.photos.unshift(this.register(row))
        count++
      } catch(err) {
        if(err.name==='QuotaExceededError'){error='本地空间不足，请清理后重试'; break}
        error=err.name==='Error' ? err.message : '保存失败，请检查浏览器存储权限'
      }
    }
    progress.textContent=''
    try {
      if(count){
        this.showDemo=false
        this.page=0
        await this.refresh()
        this.album.close()
        this.scene?.reset()
      }
      this.toast(error ? '成功 '+count+' 张，失败 '+(files.length-count)+' 张。'+error : '已保存 '+count+' 张照片',error?6000:2500)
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
    this.releaseExamples()
    this.storage.close()
  }
}
