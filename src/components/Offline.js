import {$} from '../utils/helpers.js'
import {toast} from './ControlPanel.js'

export function offline(uploader){
  const install=$('#installApp'),update=$('#updateApp'),note=$('#offlineNote')
  let prompt,applying=false
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault()
    prompt=event
    install.hidden=false
  })
  install.onclick=async()=>{
    install.hidden=true
    try{await prompt?.prompt()}catch{toast('暂时无法安装，请使用浏览器菜单。')}
    prompt=null
  }
  window.addEventListener('appinstalled',()=>{install.hidden=true})
  const sw=navigator.serviceWorker
  if(!sw)return
  note.hidden=false
  note.textContent='首次联网后可缓存圣诞树和示例图。'
  sw.addEventListener('message',e=>{
    if(e.data==='close-others'){
      applying=false
      toast('请先关闭其他圣诞树页面，再更新。')
    }
  })
  sw.addEventListener('controllerchange',()=>{
    if(applying)location.reload()
  })
  sw.register('./sw.js',{scope:'./',updateViaCache:'none'}).then(reg=>{
    const offer=()=>{
      if(!reg.waiting||!sw.controller)return
      update.hidden=false
      toast('发现新版本，可在相册工具箱中重新打开。',5400)
    }
    const monitor=()=>{
      const worker=reg.installing
      worker?.addEventListener('statechange',()=>{if(worker.state==='installed')offer()})
    }
    reg.addEventListener('updatefound',monitor)
    monitor();offer()
    sw.ready.then(()=>{note.textContent='可离线重开 · 照片保存在本机浏览器'})
    update.onclick=()=>{
      if(applying||!reg.waiting)return
      if(uploader.busy||!$('#audio').paused||document.querySelector('[data-playing]')){
        toast('请先完成导入或停止播放，再更新。')
        return
      }
      applying=true
      reg.waiting.postMessage('apply-update')
    }
  }).catch(()=>{note.textContent='离线缓存不可用，仍可在线使用。'})
}
