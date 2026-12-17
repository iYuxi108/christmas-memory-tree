import assert from 'node:assert/strict'
import {live,ready} from './live.mjs'

const text='这一年我们在大雪里许愿也在明亮灯光下面拍照愿这一刻一直留在心里呢真好呀哈'
assert.equal([...text].length,36)
const range=(p,a,b)=>p.waitForFunction(([i,note])=>storyPlayer.open&&app.story.index===i&&!app.story.loading&&storyPhoto.naturalWidth>0&&storyCaption.textContent===note,[a,b])
const read=p=>p.evaluate(()=>{
  const bounds=id=>document.getElementById(id).getBoundingClientRect().toJSON()
  const css=getComputedStyle(storyCaption)
  const im=getComputedStyle(storyPhoto)
  const parent=getComputedStyle(storyPlayer)
  return {photo:bounds('storyPhoto'),note:bounds('storyCaption'),bar:document.querySelector('.storyBar').getBoundingClientRect().toJSON(),display:css.display,position:css.position,size:parseFloat(css.fontSize),line:parseFloat(css.lineHeight),background:css.backgroundColor,foreground:css.color,fit:im.objectFit,
    inset:[parent.paddingTop,parent.paddingRight,parent.paddingBottom,parent.paddingLeft].map(parseFloat)}
})
function luminance(css){
  const values=css.match(/\d+/g).slice(0,3).map(x=>Number(x)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4)
  return values[0]*.2126+values[1]*.7152+values[2]*.0722
}
const cases=[
  {name:'desktop',size:{width:1366,height:768}},
  {name:'phone portrait',size:{width:390,height:844},touch:true},
  {name:'notched landscape',size:{width:844,height:390},touch:true,safe:['18px','20px','37px']},
  {name:'narrow portrait',size:{width:320,height:530},touch:true,safe:['24px','30px','14px']},
  {name:'short landscape',size:{width:568,height:320},touch:true,safe:['14px','18px','32px']}
]
for(const {name,size,touch,safe} of cases)await live(async p=>{
  const press=s=>touch?p.locator(s).tap():p.click(s)
  const open=async()=>{for(const id of ['library','studioOpen','storyOpen'])await press('#'+id)}
  const images=await p.evaluate(()=>{
    return ['light','dark','busy'].map((kind,index)=>{
      const canvas=document.createElement('canvas')
      canvas.width=640;canvas.height=480+index*170
      const c=canvas.getContext('2d')
      c.fillStyle=kind==='light'?'#fff8db':kind==='dark'?'#171015':'#b4688e'
      c.fillRect(0,0,canvas.width,canvas.height)
      if(kind==='busy')for(let y=0;y<canvas.height;y+=16)for(let x=0;x<canvas.width;x+=16){
        c.fillStyle=(x+y)%32?'#eee5fb':'#251717';c.fillRect(x,y,16,16)
      }
      return [kind,canvas.toDataURL('image/png').split(',')[1]]
    })
  })
  await p.setInputFiles('#files',images.map(([name,base64])=>({name:name+'.png',mimeType:'image/png',buffer:Buffer.from(base64,'base64')})))
  await p.waitForFunction(()=>!app.uploader.busy&&app.uploader.photos.length===3)
  if(safe)await p.evaluate(([t,b,s])=>{for(const [key,value] of Object.entries({'--top-inset':t,'--bottom-inset':b,'--side-inset':s}))document.documentElement.style.setProperty(key,value)},safe)
  await open()
  for(let i=0;i<3;i++)await p.locator('#storyGrid button').nth(i)[touch?'tap':'click']()
  const notes=p.locator('#storyShots input')
  for(let i=0;i<3;i++)await notes.nth(i).fill(text)
  await press('#storyStart')
  await range(p,0,text)
  await press('#storyPause')
  const evidence=[]
  for(let i=0;i<3;i++){
    await range(p,i,text)
    const m=await read(p)
    assert.ok(m.note.top>=m.photo.bottom-.5,'caption overlays image '+JSON.stringify(m))
    assert.ok(m.bar.top>=m.note.bottom+2,'caption overlays controls '+JSON.stringify(m))
    assert.ok(m.photo.top>=m.inset[0]-3&&m.note.right<size.width-m.inset[1]+3&&m.bar.bottom<=size.height-m.inset[2]+1,'safe area '+JSON.stringify(m))
    assert.ok(m.photo.height>=60,'not enough room for the photo '+JSON.stringify(m))
    assert.ok(m.size>=16);assert.equal(m.position,'relative');assert.equal(m.fit,'contain')
    const contrast=(luminance(m.background)+.05)/(luminance(m.foreground)+.05)
    assert.ok(contrast>=4.5)
    assert.equal(await p.textContent('#storyCaption'),text)
    assert.ok(await p.locator('#storyCaption').evaluate(x=>x.scrollHeight<=x.clientHeight+.5&&x.scrollWidth<=x.clientWidth+.5),'caption truncated')
    evidence.push({photo:images[i][0],clearance:+(m.note.top-m.photo.bottom).toFixed(1),contrast:+contrast.toFixed(2),noteHeight:Math.round(m.note.height),photoHeight:Math.round(m.photo.height),size:m.size})
    if(i<2)await press('#storyNext')
  }
  await press('#storyExit')
  await p.reload();await ready(p);await open()
  for(let i=0;i<3;i++)assert.equal(await notes.nth(i).inputValue(),text)
  await notes.nth(0).fill('')
  await notes.nth(1).fill('雪')
  await press('#storyStart');await range(p,0,'');await press('#storyPause')
  const empty=await read(p)
  assert.equal(empty.display,'none')
  await press('#storyNext');await range(p,1,'雪')
  const short=await read(p)
  assert.ok(short.note.height<evidence[1].noteHeight)
  await press('#storyExit')
  await press('#library')
  await p.locator('#grid .preview').first()[touch?'tap':'click']()
  assert.equal(await p.locator('#exampleNote').evaluate(el=>getComputedStyle(el).position),'absolute')
  assert.equal(await p.locator('#viewer').evaluate(el=>el.open),true)
  await press('#exit')
  console.log(name,'PASS',JSON.stringify(evidence),'blank note, 1 vs 36 characters, persistence, next and full-viewer isolation')
},{viewport:size,...(touch?{hasTouch:true,isMobile:true}:{})})
