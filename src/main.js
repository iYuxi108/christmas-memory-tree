import { storage,opened,album } from './storage/album.js'
import { SceneManager } from './scene/SceneManager.js'
import {MemoryNebula} from './scene/MemoryNebula.js'
import { IntroAnimation } from './scene/IntroAnimation.js'
import { PhotoViewer } from './components/PhotoViewer.js'
import { offline } from './components/Offline.js'
import { wishEditor } from './components/WishEditor.js'
import { PhotoStory } from './components/PhotoStory.js'
import { setupVideo } from './components/VideoPanel.js'
import { PhotoUploader } from './components/PhotoUploader.js'
import { panel, toast } from './components/ControlPanel.js'
import { setupMusic } from './components/MusicPlayer.js'
import { $ } from './utils/helpers.js'

// Some mobile browsers move their toolbars without resizing the layout viewport.
// Follow the visible height at normal scale and leave browser zoom alone.
const viewport=window.visualViewport
function fitViewport(){
  if(viewport && Math.abs(viewport.scale-1)>.02) return
  const height=Math.floor(Math.min(innerHeight,viewport?.height || innerHeight))
  if(height<=0) return
  const root=document.documentElement
  if(height<innerHeight) root.style.setProperty('--view-height',height+'px')
  else root.style.removeProperty('--view-height')
  root.classList.toggle('short-view',height<=300)
}
fitViewport()
window.addEventListener('resize',fitViewport)
window.addEventListener('pageshow',fitViewport)
viewport?.addEventListener('resize',fitViewport)

const viewer=new PhotoViewer(toast)
const failure=message=>{
  $('#problem').hidden=!message
  $('#problem').textContent=message
}
let scene
try{
  scene=new SceneManager($('#stage'),(item,origin)=>viewer.show(item,origin),failure)
}catch(error){
  $('.greeting').style.visibility=''
  $('#skipIntro').hidden=true
  console.warn('3D 场景初始化失败',error)
  failure('无法启动 3D 场景。请使用支持 WebGL 2 的浏览器，启用硬件加速后刷新。你仍可管理照片。')
}
if(scene){
  try{
    scene.intro=new IntroAnimation(scene)
  }catch(error){
    console.warn('开场初始化失败，直接显示圣诞树',error)
    $('.greeting').style.visibility=''
    $('.greeting img').style.opacity=''
    $('.greeting p').style.opacity=''
    $('.greeting canvas')?.remove()
    $('#skipIntro').hidden=true
  }
}
panel(scene)
const uploader=new PhotoUploader(scene,viewer,toast,storage)
if(scene)scene.nebula=new MemoryNebula(scene,viewer,toast,uploader)
else $('#nebulaOpen').disabled=true
viewer.storage=storage
uploader.init(album)
$('#studioOpen').onclick=()=>$('#studio').showModal()
const wish=wishEditor(scene,storage,opened)
const story=new PhotoStory(uploader)
if(import.meta.env.PROD)offline(uploader)
const music=setupMusic(toast,storage,opened)
if(scene){scene.sampleMusic=music.sample;scene.sampleAccent=()=>music.accent}
const video=setupVideo(story,wish,music)

function dispose() {
  window.removeEventListener('resize',fitViewport)
  window.removeEventListener('pageshow',fitViewport)
  viewport?.removeEventListener('resize',fitViewport)
  video.dispose()
  music.dispose()
  uploader.dispose()
  scene?.dispose()
}
window.addEventListener('pagehide',e=>{ if(!e.persisted) dispose() })
if(import.meta.hot) import.meta.hot.dispose(dispose)

// Module exports also let the development regression suite inspect live objects.
export {scene,uploader,viewer,music,storage,wish,story}
