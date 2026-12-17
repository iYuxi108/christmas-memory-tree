import assert from 'node:assert/strict'
import {live,demo} from './live.mjs'
await live(async p=>{
  await p.setInputFiles('#files',Array.from({length:20},(_,i)=>demo(i)))
  await p.waitForFunction(()=>app.uploader.photos.length===20&&!app.uploader.busy)
  await p.click('#library');await p.click('#studioOpen');await p.click('#storyOpen')
  await p.waitForSelector('#storyEditor[open]')
  for(const index of [0,19,4,3,9])await p.locator('#storyGrid button').nth(index).click()
  for(const [width,height] of [[1366,768],[390,844],[844,390],[280,510]]){
    await p.setViewportSize({width,height})
    const state=await p.evaluate(()=>{
      const g=document.getElementById('storyGrid')
      const boxes=Array.from(g.querySelectorAll('button'),b=>b.getBoundingClientRect())
      const target=boxes[11],next=boxes[18]
      const overlap=boxes.filter((b,i)=>boxes.some((u,j)=>j>i&&
        Math.min(u.right,b.right)-Math.max(u.left,b.left)>1&&Math.min(u.bottom,b.bottom)-Math.max(u.top,b.top)>1)).length
      return {rows:getComputedStyle(g).gridTemplateRows,height:g.clientHeight,cell:target.height,
        y:[target.y,next.y],overlap,overflow:g.scrollWidth-g.clientWidth}
    })
    console.log(width,height,state)
    assert.equal(state.overlap,0)
    assert.ok(state.height>50&&state.cell>=50&&state.overflow<2)
    await p.locator('#storyGrid button').nth(11).click()
    assert.equal(await p.evaluate(()=>app.story.shots.length),6)
    await p.locator('#storyGrid button').nth(11).click()
  }
  console.log('PASS desktop and narrow story grid, actual sixth selection and deselection')
})
