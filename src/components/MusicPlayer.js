import {beatClock} from '../scene/BeatEnvelope.js'
import { $ } from '../utils/helpers.js'

const bundled=import.meta.env.BASE_URL+'assets/music/winter.wav'
const defaultName='默认曲目 · 冬日八音盒'

// Test the candidate separately so a bad selection never interrupts the old song.
function checkTrack(url){
  return new Promise((resolve,reject)=>{
    const probe=new Audio()
    const timer=setTimeout(()=>finish(false),15000)
    function finish(ok){
      clearTimeout(timer)
      probe.onloadedmetadata=probe.onerror=null
      probe.removeAttribute('src')
      probe.load()
      if(ok) resolve()
      else reject(new Error('音乐损坏或浏览器不支持，请尝试 MP3 或 WAV。'))
    }
    probe.preload='metadata'
    probe.onloadedmetadata=()=>finish(probe.duration>0)
    probe.onerror=()=>finish(false)
    probe.src=url
  })
}

// The element feeds the speakers once. A silent side branch reads low-frequency
// energy; changing tracks does not rewire, duplicate or restart the graph.
function lighting(audio,toggle){
  const accents=$('#accents'),clock=beatClock()
  let accent=0
  const reset=()=>{accent=0;level=0;clock.reset()}
  audio.addEventListener('seeking',reset)
  audio.addEventListener('seeked',reset)
  accents.onchange=()=>clock.reset()
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  let context,source,meter,bins,failed=false,level=0
  async function connect(){
    if(failed||!toggle.checked||reduced.matches)return
    try{
      context??=new (window.AudioContext||window.webkitAudioContext)()
      if(context.state!=='running')await context.resume()
      if(source||failed||context.state!=='running')return
      meter=context.createAnalyser()
      meter.fftSize=2048
      meter.smoothingTimeConstant=.67
      bins=new Uint8Array(meter.frequencyBinCount)
      source=context.createMediaElementSource(audio)
      source.connect(context.destination)
      source.connect(meter)
    }catch{
      failed=true
      toggle.checked=false
      toggle.disabled=accents.disabled=true
      toggle.parentElement.title='当前浏览器不支持灯效分析，仍可播放音乐。'
      if(!source)context?.close().catch(()=>{})
    }
  }
  toggle.onchange=()=>{clock.reset();accents.disabled=!toggle.checked;if(!audio.paused)connect()}
  function sample(dt){
    accent=0
    if(document.hidden||reduced.matches||audio.seeking){reset();return 0}
    let goal=0
    if(toggle.checked&&source&&context.state==='running'&&!audio.muted&&!audio.paused&&audio.readyState>=2){
      meter.getByteFrequencyData(bins)
      const hz=context.sampleRate/meter.fftSize
      let peak=0
      for(let i=Math.ceil(45/hz);i*hz<=310&&i<bins.length;i++)peak=Math.max(peak,bins[i]/255)
      goal=.17*peak*peak*Math.sqrt(audio.volume)
      if(accents.checked)accent=clock.sample(audio.currentTime,peak*peak)*Math.sqrt(audio.volume)
    }else clock.reset()
    level+=(goal-level)*(1-Math.exp(-dt*(goal>level?7:4.5)))
    return level<.0001?0:Math.min(.17,level)
  }
  return {connect,sample,reset,get accent(){return accent},dispose(){
    failed=true
    source?.disconnect();meter?.disconnect()
    if(context&&context.state!=='closed')context.close().catch(()=>{})
  }}
}

export function setupMusic(toast,storage,ready){
  const button=$('#music'),audio=$('#audio'),box=$('#musicBox'),slider=$('#volume')
  const light=lighting(audio,$('#pulse'))
  const dialog=$('#tracks'),name=$('#trackName'),hint=$('#trackHint')
  const picker=$('#trackFile'),choose=$('#pickTrack'),restore=$('#restoreTrack')
  const seek=$('#trackSeek')
  audio.ontimeupdate=audio.ondurationchange=()=>{
    seek.disabled=!audio.src||!Number.isFinite(audio.duration)||audio.duration<=0
    if(!seek.disabled){seek.max=audio.duration;seek.value=audio.currentTime}
  }
  seek.oninput=()=>{if(!seek.disabled)audio.currentTime=Number(seek.value)}
  const tip=hint.textContent
  let timer,customURL,disposed=false,busy=true,persistent=false
  function message(text,error=false){
    hint.textContent=text
    hint.classList.toggle('error',error)
  }
  function lock(value){
    busy=value
    choose.disabled=busy
    restore.disabled=busy || !customURL
    button.disabled=busy
  }
  const reveal=()=>{
    box.classList.add('show')
    clearTimeout(timer)
    timer=setTimeout(()=>box.classList.remove('show'),4000)
  }
  const state=playing=>{
    button.setAttribute('aria-pressed',String(playing))
    button.title=playing?'暂停音乐':'播放音乐'
    button.setAttribute('aria-label',button.title)
    button.querySelector('use').setAttribute('href',playing?'#pause':'#musicIcon')
  }
  const volume=()=>{
    audio.volume=Number(slider.value)/100
    audio.muted=slider.value==='0'
  }
  slider.oninput=()=>{ volume(); reveal() }
  volume()
  async function play(){
    if(!audio.src || audio.error) audio.src=customURL || bundled
    try{await audio.play()}catch(e){
      if(e.name!=='AbortError') toast('音乐无法播放，请检查本地音乐文件及浏览器权限')
    }
  }
  button.onclick=()=>{
    reveal()
    if(!audio.paused) audio.pause()
    else {light.connect();play()}
  }
  audio.onplaying=()=>state(true)
  audio.onpause=()=>state(!audio.paused)
  audio.onerror=()=>{state(false);toast('未找到可播放的本地音乐，仍可正常浏览圣诞树')}

  function setTrack(url,title){
    light.reset()
    const resume=!audio.paused
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
    if(customURL) URL.revokeObjectURL(customURL)
    customURL=url
    name.textContent=name.title=title
    state(false)
    if(resume) play()
  }
  async function change(file){
    if(busy || disposed) return
    lock(true)
    let url
    try{
      if(file){
        if(!/\.(mp3|wav|m4a|ogg|aac|flac|webm)$/i.test(file.name) || /^video\//.test(file.type))
          throw new Error('请选择支持的音频文件。')
        if(!file.size || file.size>30*1024*1024) throw new Error('文件为空或超过 30 MiB，请重新选择。')
        message('正在检查音乐…')
        url=URL.createObjectURL(file)
        await checkTrack(url)
      }
      if(disposed) return
      if(persistent){
        try {await storage.saveMusic(file)}
        catch {throw new Error('保存失败，请检查浏览器存储空间。原曲目已保留。')}
      }
      if(disposed) return
      setTrack(url,file?.name || defaultName)
      url=null
      message(persistent ? tip : '存储不可用，选择仅在本次打开期间有效。')
      dialog.close()
      toast(file ? (persistent ? '已更换音乐' : '已更换音乐，仅本次有效') : '已恢复默认音乐')
    }catch(error){
      message(error.message,true)
      if(!dialog.open) toast(error.message)
    }finally{
      if(url) URL.revokeObjectURL(url)
      lock(false)
    }
  }
  $('#changeTrack').onclick=()=>{
    box.classList.remove('show')
    dialog.showModal()
  }
  choose.onclick=()=>picker.click()
  picker.onchange=()=>{
    const file=picker.files[0]
    picker.value=''
    if(file) change(file)
  }
  restore.onclick=()=>change(null)
  lock(true)
  ready.then(async()=>{
    const file=await storage.music()
    if(disposed) return
    persistent=true
    if(file) setTrack(URL.createObjectURL(file),file.name)
  }).catch(()=>{
    message('存储不可用，选择仅在本次打开期间有效。')
  }).finally(()=>lock(false))
  return {
    sample:light.sample,
    get accent(){return light.accent},
    get source(){return customURL||bundled},
    dispose(){
      light.dispose()
      disposed=true
      clearTimeout(timer)
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      if(customURL) URL.revokeObjectURL(customURL)
    }
  }
}
