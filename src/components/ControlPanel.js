import { $ } from '../utils/helpers.js'

let timer
export function toast(message,duration=3200) {
  clearTimeout(timer)
  $('#toast').textContent=message
  timer=setTimeout(()=>$('#toast').textContent='',duration)
}

export function panel(scene) {
  const reset=$('#reset')
  reset.disabled=!scene
  reset.onclick=()=>{
    scene?.reset()
    reset.querySelector('svg').animate([{transform:'rotate(-360deg)'},{transform:'none'}],{duration:570,easing:'ease-out'})
  }
  const fs=$('#fullscreen')
  const root=document.documentElement
  const sync=()=>{
    const active=document.fullscreenElement || document.webkitFullscreenElement
    fs.title=active?'退出全屏':'进入全屏'
    fs.setAttribute('aria-label',fs.title)
    fs.querySelector('use').setAttribute('href',active?'#contract':'#expand')
  }
  fs.onclick=async()=>{
    try {
      if(document.fullscreenElement || document.webkitFullscreenElement)
        await (document.exitFullscreen || document.webkitExitFullscreen).call(document)
      else await (root.requestFullscreen || root.webkitRequestFullscreen).call(root)
    } catch { toast('当前浏览器不支持全屏，或全屏权限受限') }
  }
  document.addEventListener('fullscreenchange',sync)
  document.addEventListener('webkitfullscreenchange',sync)
  for(const button of document.querySelectorAll('.panel [data-close]'))
    button.onclick=()=>button.closest('dialog').close()
  for(const dialog of document.querySelectorAll('dialog.panel')){
    dialog.addEventListener('click',e=>{
      if(e.target!==dialog) return
      const r=dialog.getBoundingClientRect()
      if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom)
        dialog.close()
    })
  }
  const status=$('#status')
  const observer=new MutationObserver(()=>{
    const visible=!!($('#progress').textContent||$('#toast').textContent)
    if(status.showPopover){
      if(visible) status.showPopover()
      else status.hidePopover()
    }else status.hidden=!visible
  })
  observer.observe(status,{childList:true,subtree:true})
}
