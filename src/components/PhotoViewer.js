import { $, loadImage } from '../utils/helpers.js'

export class PhotoViewer {
  constructor(toast) {
    this.toast=toast
    this.dialog=$('#viewer')
    this.img=$('#fullImage')
    this.frame=$('#print')
    $('#exit').onclick=()=>this.close()
    this.dialog.addEventListener('click',e=>{
      if(e.target===this.dialog) this.close()
    })
    this.dialog.addEventListener('cancel',e=>{
      e.preventDefault()
      this.close()
    })
    this.dialog.addEventListener('close',()=>{
      this.closing=false
      this.dialog.classList.remove('closing')
      this.origin=null
      this.item=null
      this.img.removeAttribute('src')
      if(this.url) URL.revokeObjectURL(this.url)
      this.url=null
      this.frame.getAnimations().forEach(a=>a.cancel())
    })
  }

  transform(){
    const origin=this.origin?.()
    if(!origin) return 'scale(.72)'
    const x=origin.x-this.dialog.clientWidth/2, y=origin.y-this.dialog.clientHeight/2
    return `translate(${x}px,${y}px) rotate(${origin.rotation}rad) scale(${origin.width/this.frame.offsetWidth})`
  }

  async close(){
    if(this.closing || !this.dialog.open) return
    this.closing=true
    try{
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
        // Start at the visible position even if the opening transition is still running.
        const style=getComputedStyle(this.frame)
        const start={transform:style.transform,opacity:style.opacity}
        this.frame.getAnimations().forEach(a=>a.cancel())
        this.dialog.classList.add('closing')
        await this.frame.animate([start,{transform:this.transform(),opacity:0}],
          {duration:280,easing:'cubic-bezier(.4,0,.25,1)',fill:'forwards'}).finished
      }
    }catch(error){
      if(error.name!=='AbortError') console.warn('照片关闭过渡中断',error)
    }finally{
      this.dialog.close()
    }
  }

  async show(item,origin,prepared){
    if(this.item || this.dialog.open) return
    this.item=item
    try {
      let url=prepared?.url??item.url
      if(prepared?.owned)this.url=url
      if(!prepared&&!item.demo){
        const blob=await this.storage.original(item.id)
        if(!blob) throw new Error()
        url=this.url=URL.createObjectURL(blob)
      }
      const image=prepared?.image??await loadImage(url)
      if(this.item!==item) return
      this.img.alt=item.name
      this.img.src=url
      this.img.width=image.width
      this.img.height=image.height
      $('#exampleNote').hidden=!item.demo
      this.dialog.showModal()
      this.origin=origin
      if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
        this.frame.animate([{transform:this.transform(),opacity:.63},{transform:'none',opacity:1}],
          {duration:440,easing:'cubic-bezier(.2,.76,.22,1)'})
      return true
    }catch{
      if(this.dialog.open) this.dialog.close()
      if(this.url) URL.revokeObjectURL(this.url)
      this.url=null
      this.item=null
      this.toast('无法加载原图，请刷新或重新添加')
      return false
    }
  }
}
