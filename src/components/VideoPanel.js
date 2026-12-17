import {$} from '../utils/helpers.js'

export function setupVideo(story,wish,music){
  const dialog=$('#moviePanel'),preview=$('#moviePreview'),link=$('#movieFile')
  const render=$('#movieRender'),cancel=$('#movieStop'),progress=$('#movieProgress')
  const format=$('#movieFormat'),sound=$('#movieSound'),status=$('#movieStatus')
  const layout=$('#movieLayout'),sample=$('#movieSample'),time=$('#movieTime'),still=$('#movieStill')
  const style=$('#movieStyle'),pause=$('#moviePause')
  const sync=$('#movieSync')
  sync.onchange=clear
  const feature=document.createElement('input')
  feature.type='checkbox';feature.id='movieFeature'
  const choice=document.createElement('label')
  choice.className='movieCheck'
  choice.append(feature,'片尾揭晓树顶主照片（将此照片写入短片）')
  sound.parentElement.after(choice)
  feature.onchange=clear
  let paused=false
  pause.onclick=()=>{
    paused=!paused
    pause.textContent=paused?'继续生成':'暂停生成'
    status.textContent=paused?'已暂停，继续时从当前帧生成。':'正在继续…'
  }
  style.onchange=clear
  const portrait=()=>layout.value==='tall'
  let task,url,api,seq=0
  function clear(){
    still.hidden=true
    if(!url)return
    preview.pause()
    preview.removeAttribute('src')
    preview.load()
    link.removeAttribute('href')
    preview.hidden=link.hidden=true
    URL.revokeObjectURL(url)
    url=null
  }
  function dispose(){seq++;task?.abort();clear()}
  dialog.addEventListener('close',dispose)
  async function check(){
    const token=++seq
    render.disabled=true
    format.replaceChildren()
    status.textContent='正在检查本机编码能力…'
    try{
      const formats=await api.formats(sound.checked,portrait())
      if(!dialog.open||token!==seq)return
      for(const entry of formats)format.add(new Option(entry.label,entry.id))
      render.disabled=!formats.length||!!task
      status.textContent=formats.length?'就绪，生成时请保持页面打开。':sound.checked?'此设备暂不支持带音乐的导出，请取消配乐重试。':'此设备缺少可用的视频编码器，请使用新版桌面浏览器。'
    }catch{status.textContent='本机编码器不可用，请使用新版桌面浏览器。'}
  }
  $('#storyExport').onclick=async()=>{
    if(task||!await story.save()||!story.editor.open)return
    dialog.showModal()
    sync.checked=sound.checked=feature.checked=false
    sync.parentElement.hidden=true
    choice.hidden=!story.uploader.featured
    style.value='story'
    layout.value="wide"
    sample.disabled=true
    render.disabled=true
    status.textContent='正在准备本机编码器…'
    try{
      api=await import('../export/StoryVideo.js')
      await check()
      sample.disabled=false
    }catch{status.textContent='编码组件未加载，请联网后重试。'}
  }
  time.onchange=()=>{still.hidden=true}
  layout.onchange=sound.onchange=()=>{
    sync.parentElement.hidden=!sound.checked
    if(!sound.checked)sync.checked=false
    clear();check()
  }
  format.onchange=clear
  cancel.onclick=()=>{task?.abort();status.textContent='正在取消…'}
  render.onclick=()=>start(false)
  sample.onclick=()=>start(true)
  async function start(previewOnly){
    if(task||!api||(!previewOnly&&!format.value))return
    const selected=format.value
    const withMusic=sound.checked
    const {signal}=task=new AbortController()
    if(!previewOnly)clear()
    dialog.dataset.playing='true'
    render.disabled=sample.disabled=layout.disabled=time.disabled=format.disabled=sound.disabled=true
    progress.value=0
    paused=false
    pause.textContent='暂停生成'
    pause.hidden=previewOnly
    sync.disabled=style.disabled=feature.disabled=true
    cancel.hidden=false
    progress.hidden=previewOnly
    status.textContent='正在准备照片…'
    try{
      await wish.loading
      await story.uploader.sync()
      const plan=story.plan
      if(plan.length!==story.shots.length||plan.length<3)throw new Error('相册已变化，请重新选择照片。')
      const blob=await api.movie({
        sync:withMusic&&sync.checked,featured:feature.checked?story.uploader.featured?.id:null,
        ribbon:style.value==='ribbon',paused:()=>paused,portrait:portrait(),previewFrame:Math.round(api.movieSpec.fps*Number(time.value)),previewCanvas:previewOnly?still:null,
        transition:story.transition,plan,uploader:story.uploader,wish:wish.art,music:withMusic?music.source:null,format:selected,signal,
        progress:(frame,total)=>{
          progress.max=total
          progress.value=frame
          if(!(frame%15))status.textContent='正在生成 · '+Math.round(frame/total*100)+'%'
        }
      })
      signal.throwIfAborted()
      if(previewOnly){
        still.hidden=false
        status.textContent='构图预览 · '+time.value+' 秒'
        return
      }
      url=URL.createObjectURL(blob)
      link.download='Christmas-Story'+(portrait()?'-9x16':'')+'.'+selected
      link.href=preview.src=url
      preview.hidden=link.hidden=false
      status.textContent='已生成 '+(portrait()?'1080×1920':'1920×1080')+' · 30 秒 · '+selected.toUpperCase()+' · '+(blob.size/1048576).toFixed(1)+' MiB。预览后可保存。'
    }catch(error){
      status.textContent=signal.aborted?'已取消生成，可以重试。':error.userMessage||'生成失败。请检查照片、音乐，或尝试其他格式。'
    }finally{
      task=null
      delete dialog.dataset.playing
      pause.hidden=cancel.hidden=progress.hidden=true
      sync.disabled=style.disabled=feature.disabled=paused=false
      sample.disabled=layout.disabled=time.disabled=format.disabled=sound.disabled=false
      render.disabled=!format.value
    }
  }
  return {dispose}
}
