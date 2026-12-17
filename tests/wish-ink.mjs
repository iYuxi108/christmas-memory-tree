import assert from 'node:assert/strict'
import {live,ready} from './live.mjs'
import {openFilm,encode,frame,out} from './film-fixture.mjs'
import {validInk,maxLines,maxPoints} from '../src/scene/Handwriting.js'
assert.ok(!validInk(Array(maxLines+1).fill([[.1,.2]]))&&!validInk([Array(maxPoints+1).fill([0,0])])&&!validInk([[[2,0]]]))
for(const touch of [true,false]){
  const network=[]
  await live(async p=>{
    const click=id=>touch?p.tap('#'+id):p.click('#'+id)
    const editor=async()=>{
      await click('library');await click('studioOpen');await click('wishes')
      await p.waitForSelector('#wishEditor[open]')
    }
    const save=async()=>{
      await click('wishSave');await p.waitForSelector('#wishEditor',{state:'hidden'})
      await p.click('#studio .close');await p.click('#album .close')
    }
    await editor()
    await p.fill('#wishText','圣诞快乐')
    await p.selectOption('#wishMode','ink')
    const box=await p.locator('#inkPad').boundingBox()
    const session=touch?await p.context().newCDPSession(p):null
    const draw=async path=>{
      for(const [n,[u,v]] of path.entries()){
        const x=box.x+u*box.width,y=box.y+v*box.height
        if(touch)await session.send('Input.dispatchTouchEvent',{type:n?'touchMove':'touchStart',touchPoints:[{x,y,id:0}]})
        else{await p.mouse.move(x,y,{steps:n?8:1});if(!n)await p.mouse.down()}
      }
      if(touch)await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
      else await p.mouse.up()
    }
    await draw([[.12,.2],[.14,.7]]);await click('inkUndo')
    assert.ok(await p.isDisabled('#inkUndo'))
    const paths=[[[.33,.15],[.30,.85]],[[.32,.52],[.47,.45]],[[.48,.15],[.45,.85]],[[.56,.38],[.54,.8],[.64,.65]],[[.57,.15]],[[.7,.72],[.75,.49],[.78,.27],[.75,.13],[.71,.26],[.69,.53],[.73,.83],[.8,.63]]]
    for(const path of paths)await draw(path)
    assert.match(await p.textContent('#inkHint'),/6 笔/)
    await click('inkPlay');await p.waitForTimeout(550)
    await p.screenshot({path:out+'176-pad-'+touch+'.jpg'})
    await save()
    const lines=await p.evaluate(()=>app.wish.art.lines)
    assert.ok(validInk(lines)&&lines[0].length>1)
    await p.reload();await ready(p)
    await p.evaluate(()=>app.wish.loading)
    assert.deepEqual(await p.evaluate(()=>app.wish.art.lines),lines)
    await editor();await click('inkClear')
    assert.ok(await p.isDisabled('#inkUndo'))
    await p.click('#wishEditor .actions [data-close]')
    await p.click('#studio .close');await p.click('#album .close')
    assert.deepEqual(await p.evaluate(()=>app.wish.art.lines),lines)
    const {x,y}=await p.evaluate(()=>{
      const s=app.scene,a=s.tree.star.position.clone().project(s.camera)
      return {x:(1+a.x)*innerWidth/2,y:(1-a.y)*innerHeight/2}
    })
    if(touch)await p.touchscreen.tap(x,y)
    else await p.mouse.click(x,y)
    await p.waitForFunction(()=>app.scene.wish.caption.layout?.drawn)
    const bounds=await p.evaluate(()=>{
      const s=app.scene,box=document.querySelector('#wishCaption').getBoundingClientRect()
      const star=s.tree.star.position.clone().project(s.camera)
      return [box.left,box.right,innerWidth,box.top,box.bottom,(1-star.y)*innerHeight/2,s.wish.still]
    })
    console.log('Handwriting bounds left,right,w,top,bottom,star,still',bounds)
    assert.ok(bounds[0]>0&&bounds[1]<bounds[2]&&bounds[3]>0&&bounds[4]<bounds[5]&&bounds[6]===touch)
    await p.screenshot({path:out+'176-web-'+touch+'.jpg'})
    await p.waitForFunction(()=>!app.scene.wish.active)
    if(!touch){
      await openFilm(p,3,false)
      for(const tall of [false,true]){
        await encode(p,tall)
        const values=[]
        for(const time of [.45,1,2,28.8])values.push((await frame(p,time,'176-film-'+tall)).top.warm)
        console.log('Ink pixels .45/1/2/28.8',tall,values)
        assert.ok(values[0]<values[1]&&values[1]<values[2]&&Math.abs(values[2]-values[3])<140)
      }
      await p.click('#moviePanel .close');await p.click('#storyEditor .close')
      await p.click('#studio .close');await p.click('#album .close')
    }
    await editor();await p.selectOption('#wishMode','text')
    assert.equal(await p.inputValue('#wishText'),'圣诞快乐')
    await save()
    assert.equal(await p.evaluate(()=>app.scene.wish.message),'圣诞快乐')
    assert.deepEqual(network,[])
    console.log('PASS pen, undo, clear, preview, save, reload, cancel, typed switch, no outbound',touch)
  },touch?{isMobile:true,hasTouch:true,viewport:{width:390,height:844},reducedMotion:'reduce'}:{},
  p=>p.on('request',r=>{if(/^https?:/.test(r.url())&&(!['127.0.0.1','localhost'].includes(new URL(r.url()).hostname)||r.method()!=='GET'))network.push(r.method())}))
}
