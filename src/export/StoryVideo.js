import {Output,BufferTarget,Mp4OutputFormat,WebMOutputFormat,Quality,CanvasSource,
  AudioBufferSource,canEncodeAudio,canEncodeVideo} from 'mediabunny'
import {blendPrint,effectiveMode} from '../scene/PrintTransition.js'
import {beatEnvelope} from '../scene/BeatEnvelope.js'
import {ribbonCue,fireworks} from './RibbonTour.js'
import {lettering} from '../scene/WishLettering.js'
import {squareCrop} from '../utils/helpers.js'
import {letters} from '../components/WishEditor.js'

export const movieSpec=Object.freeze({fps:30,width:1920,height:1080,seconds:30})
const {fps}=movieSpec
export function dimensions(portrait=false){
  return portrait?{width:1080,height:1920}:{width:1920,height:1080}
}
// Layout is measured in design units; draw directly to native Full HD pixels.
const scale=1.5
const pixels=new Quality({bitrate:8_000_000}),sound=new Quality({bitrate:128_000})
const configs=[
  {id:'mp4',label:'MP4 · H.264',video:'avc',audio:'aac',muxer:Mp4OutputFormat},
  {id:'webm',label:'WebM · VP9',video:'vp9',audio:'opus',muxer:WebMOutputFormat},
  {id:'webm',label:'WebM · VP8',video:'vp8',audio:'opus',muxer:WebMOutputFormat},
]
export async function formats(withMusic=false,portrait=false){
  const {width,height}=dimensions(portrait)
  if(!window.createImageBitmap||!window.VideoEncoder||!window.VideoFrame||withMusic&&(!window.AudioEncoder||!window.OfflineAudioContext))return []
  const result=[]
  for(const profile of configs){
    if(result.some(c=>c.id===profile.id))continue
    try{
      if(!await canEncodeVideo(profile.video,{width,height,frameRate:fps,quality:pixels}))continue
      if(withMusic&&!await canEncodeAudio(profile.audio,{numberOfChannels:2,sampleRate:48000,quality:sound}))continue
      result.push(profile)
    }catch{ /* Unsupported profile; try the next browser encoder. */ }
  }
  return result
}

async function soundtrack(url,duration,signal){
  const rate=48000
  const ctx=new OfflineAudioContext(2,Math.round(rate*duration),rate)
  const source=ctx.createBufferSource(),gain=ctx.createGain()
  try{
    const response=await fetch(url,{signal})
    if(!response.ok)throw new Error('music unavailable')
    source.buffer=await ctx.decodeAudioData(await response.arrayBuffer())
    signal.throwIfAborted()
    source.loop=true
    gain.gain.setValueAtTime(0,0)
    gain.gain.linearRampToValueAtTime(.74,.16)
    gain.gain.setValueAtTime(.74,duration-.55)
    gain.gain.linearRampToValueAtTime(0,duration)
    source.connect(gain);gain.connect(ctx.destination)
    source.start(0);source.stop(duration)
    return await ctx.startRendering()
  }catch(error){
    signal.throwIfAborted()
    throw Object.assign(new Error('audio'),{userMessage:'无法读取当前音乐，请换曲或取消配乐重试。'})
  }finally{source.disconnect();gain.disconnect();source.buffer=null}
}

// Only hold one decoded original at a time. The rotated print is 606 px
// across in the finished film, larger than the 448 px album thumbnail.
async function printBitmap(storage,id,signal){
  const file=await storage.original(id)
  if(!file)throw new Error('missing photo')
  signal.throwIfAborted()
  const source=await createImageBitmap(file)
  const square=document.createElement('canvas')
  try{
    signal.throwIfAborted()
    square.width=square.height=720
    const ctx=square.getContext('2d',{alpha:false})
    ctx.imageSmoothingQuality='high'
    ctx.fillStyle='#f8eddd'
    ctx.fillRect(0,0,720,720)
    squareCrop(ctx,source,0,0,720)
    return await createImageBitmap(square)
  }finally{source.close();square.width=square.height=0}
}

function compose(ctx,stage,image,shot,title,index,total,u,at,portrait,tour,modest,blend){
  const layoutWidth=portrait?720:1280,layoutHeight=portrait?1280:720
  const treeX=portrait?0:560,treeY=portrait?44:0
  const photoX=portrait?360:310,photoY=portrait?915:337
  ctx.fillStyle='#09152a'
  ctx.fillRect(0,0,layoutWidth,layoutHeight)
  ctx.drawImage(stage,treeX,treeY,720,720)
  if(portrait){
    // Feather the square scene into the full portrait background, not a center crop.
    for(const [a,b] of [[44,102],[764,696]]){
      const edge=ctx.createLinearGradient(0,a,0,b)
      edge.addColorStop(0,'#09152a');edge.addColorStop(1,'#09152a00')
      ctx.fillStyle=edge;ctx.fillRect(0,Math.min(a,b),720,Math.abs(b-a))
    }
  }
  if(title){
    const shade=ctx.createLinearGradient(0,treeY,0,treeY+title.height+56)
    shade.addColorStop(0,'#050d19b0');shade.addColorStop(1,'#050d1900')
    ctx.fillStyle=shade;ctx.fillRect(treeX,treeY,720,title.height+56)
  }
  if(!portrait){
  const sky=ctx.createLinearGradient(0,0,760,0)
  sky.addColorStop(0,'#0c1a32');sky.addColorStop(.74,'#0b1931')
  sky.addColorStop(1,'#0b193100')
  ctx.fillStyle=sky
  ctx.fillRect(0,0,760,720)
  }
  if(tour)fireworks(ctx,treeX,treeY,tour.finale,tour.still,modest)
  ctx.textAlign='center'
  ctx.fillStyle='#efc78c'
  ctx.font='600 18px Georgia,serif'
  ctx.fillText('C H R I S T M A S    /    0'+(index+1)+'   ·   0'+total,photoX,portrait?1238:56)
  ctx.save()
  ctx.translate(photoX,photoY)
  if(portrait)ctx.scale(.84,.84)
  ctx.rotate((index%2?1:-1)*(.05-.018*u))
  ctx.shadowColor='#010816';ctx.shadowBlur=34*scale;ctx.shadowOffsetY=14*scale
  ctx.fillStyle='#fff7e9'
  ctx.fillRect(-220,-224,440,474)
  ctx.shadowColor='transparent'
  blendPrint(ctx,blend.previous,image,-202,-206,404,blend.mode,blend.elapsed)
  ctx.fillStyle='#724530'
  ctx.font='italic 23px Georgia,serif'
  ctx.fillText('Merry Christmas',0,232)
  ctx.restore()
  const glyphs=letters(shot.caption,36)
  ctx.font='500 24px "Microsoft YaHei","PingFang SC",sans-serif'
  ctx.fillStyle='#fff5df'
  const lines=glyphs.length>18?[glyphs.slice(0,18),glyphs.slice(18)]:[glyphs]
  lines.forEach((line,i)=>ctx.fillText(line.join(''),photoX,(portrait?1164:634)+(lines.length===1?18:34*i),portrait?630:515))
  if(!tour||tour.writing>0)title?.draw(ctx,treeX+360,treeY+18+title.height/2,tour?tour.writing:at/1.5)
  ctx.fillStyle='#eec785'
  ctx.fillRect(0,layoutHeight-4,layoutWidth*(tour?tour.phase:(index+u)/total),4)
}

export async function movie({plan,uploader,wish='',music,format,signal,progress=()=>{},seconds=movieSpec.seconds,portrait=false,transition='cut',sync=false,featured=null,ribbon=false,paused,previewFrame,previewCanvas}){
  if(plan.length<3||plan.length>6||!Number.isFinite(seconds)||seconds<1||seconds>movieSpec.seconds)
    throw new Error('invalid story')
  // Map the live story timeline onto the film without changing playback in the editor.
  const timelineEnd=plan.at(-1).start+plan.at(-1).duration
  const {width,height}=dimensions(portrait)
  const profile=previewCanvas?null:(await formats(!!music,portrait)).find(e=>e.id===format)
  if(!profile&&!previewCanvas)throw new Error('unsupported codec')
  signal.throwIfAborted()
  const scene=uploader.scene,initialPage=uploader.page
  const frames=Math.round(seconds*fps)
  const still=scene.wish.reduced.matches,modest=scene.adaptive.level===0
  const title=wish?lettering(wish,560,32,{still:scene.wish.reduced.matches}):null
  const images=[]
  const hidden=uploader.featured?.id
  const previousExclusion=scene.photos.excludeId
  const canvas=document.createElement('canvas')
  canvas.width=width;canvas.height=height
  const ctx=canvas.getContext('2d',{alpha:false})
  ctx.scale(scale,scale)
  ctx.imageSmoothingQuality='high'
  const output=previewCanvas?null:new Output({format:new profile.muxer(),target:new BufferTarget()})
  let success=false,writing,audioError,captured=false
  try{
    for(const shot of plan){
      signal.throwIfAborted()
      images.push(await printBitmap(uploader.storage,shot.id,signal))
    }
    const hero=featured?await printBitmap(uploader.storage,featured,signal):null
    if(hero)images.push(hero)
    const buffer=music&&(!previewCanvas||sync)?await soundtrack(music,seconds,signal):null
    signal.throwIfAborted()
    const envelope=sync&&buffer&&!still?beatEnvelope(buffer):null
    const mode=effectiveMode(transition,modest,still)
    const paint=async frame=>{
      const at=frame/fps,t=frame/frames*timelineEnd
      const tour=ribbon?ribbonCue(at/seconds*30,plan,portrait,still):null
      const index=tour?.index??plan.findLastIndex(s=>s.start<=t)
      const shot=plan[index]
      const u=tour?.u??(t-shot.start)/shot.duration
      if(uploader.page!==shot.page){
        uploader.page=shot.page
        await uploader.refresh()
        signal.throwIfAborted()
      }
      const angle=shot.camera.angle+.24*(u-.5)
      const reveal=hero&&at/seconds>=28/30
      const start=reveal?28/30:tour?(4+index*19/plan.length)/30:shot.start/timelineEnd
      const blend={mode,previous:images[reveal?index:index-1],elapsed:at-start*seconds}
      const camera=tour?.camera??{...shot.camera,angle}
      scene.renderAt(at,{...camera,...envelope?.(at)},stage=>compose(ctx,stage,
        reveal?hero:images[index],reveal?{caption:'树顶主照片'}:shot,title,index,plan.length,u,at,portrait,tour,modest,blend))
    }
    const startCapture=()=>{
      scene.beginCapture(1080,title?(title.height+26)/720:0)
      captured=true
      // A main photo outside the story must not leak via a background ornament.
      if(hidden&&!plan.some(shot=>shot.id===hidden))scene.photos.excludeId=hidden
    }
    if(previewCanvas){
      startCapture()
      await paint(Math.max(0,Math.min(frames-1,previewFrame||0)))
      previewCanvas.width=width/2;previewCanvas.height=height/2
      previewCanvas.getContext('2d').drawImage(canvas,0,0,width/2,height/2)
      return
    }
    const video=new CanvasSource(canvas,{codec:profile.video,quality:pixels,keyFrameInterval:2})
    output.addVideoTrack(video,{frameRate:fps})
    let audio
    if(buffer){
      audio=new AudioBufferSource({codec:profile.audio,quality:sound})
      output.addAudioTrack(audio)
    }
    signal.throwIfAborted()
    await output.start()
    if(audio)writing=audio.add(buffer).then(()=>audio.close()).catch(error=>{audioError=error})
    startCapture()
    for(let frame=0;frame<frames;frame++){
      signal.throwIfAborted()
      while(paused?.()){
        await new Promise(resolve=>setTimeout(resolve,60))
        signal.throwIfAborted()
      }
      if(audioError)throw audioError
      const at=frame/fps
      await paint(frame)
      await video.add(at,1/fps)
      progress(frame+1,frames)
      if(frame%6===0)await new Promise(resolve=>setTimeout(resolve,0))
    }
    video.close()
    await writing
    if(audioError)throw audioError
    signal.throwIfAborted()
    await output.finalize()
    success=true
    return new Blob([output.target.buffer],{type:'video/'+format})
  }finally{
    if(!success&&output)await output.cancel().catch(()=>{})
    await writing
    for(const image of images)image.close()
    canvas.width=canvas.height=0
    if(captured){
      try{
        if(uploader.page!==initialPage){uploader.page=initialPage;await uploader.refresh()}
      }finally{scene.photos.excludeId=previousExclusion;scene.endCapture()}
    }
  }
}
