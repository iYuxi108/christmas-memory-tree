import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { nextPattern, samplePattern } from '../src/scene/WishPatterns.js'

const labels=['snowflake','crescent','reindeer','planet']
for(const previous of [-1,0,1,2,3]){
  const counts=[0,0,0,0]
  for(let i=0;i<1200;i++) counts[nextPattern(previous,i/1200)]++
  assert.deepEqual(counts,labels.map((_,i)=>i===previous?0:previous===-1?300:400))
}
console.log('PASS all four first choices and twelve non-repeating transitions')

// Match the uploaded position and color prefixes to the four actual shapes.
// The seeded sequence is independent of whether a mobile or full tree is drawn.
const signatures=labels.map((_,i)=>{
  const {positions,colors}=samplePattern(i,16)
  return {positions:[...positions],colors:[...colors]}
})
function observe(){
  window.wishes={positions:[],colors:[]}
  const gl=WebGL2RenderingContext.prototype
  const upload=gl.bufferSubData,locate=gl.getUniformLocation,uniform=gl.uniform1f
  const clocks=new WeakSet()
  gl.getUniformLocation=function(program,name){
    const loc=locate.call(this,program,name)
    if(name==='wishTime' && loc) clocks.add(loc)
    return loc
  }
  gl.uniform1f=function(loc,v){
    if(clocks.has(loc)) window.wishes.time=v
    return uniform.call(this,loc,v)
  }
  gl.bufferSubData=function(target,offset,data,...rest){
    const result=upload.call(this,target,offset,data,...rest)
    if(target===this.ARRAY_BUFFER && data instanceof Float32Array){
      for(const [key,size] of [['positions',4],['colors',3]]){
        if([17900,28700].includes(data.length/size))
          window.wishes[key].push(Array.from(data.subarray(0,16*size)))
      }
    }
    return result
  }
}

const errors=[]
const url=process.env.TEST_URL || 'http://127.0.0.1:5173/'
await mkdir('.test-output',{recursive:true})
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome',args:['--enable-unsafe-swiftshader']})
try{
  for(const mobile of [false,true]){
    const p=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1366,height:768},
      hasTouch:mobile,isMobile:mobile,reducedMotion:mobile?'reduce':'no-preference'})
    p.setDefaultTimeout(12000)
    p.on('pageerror',e=>errors.push(e.message))
    p.on('console',m=>{if(['warning','error'].includes(m.type())) errors.push(m.text())})
    await p.addInitScript(observe)
    await p.goto(url,{waitUntil:'networkidle'})
    if(!mobile) await p.click('#skipIntro')
    await p.waitForFunction(()=>window.wishes.time===0)
    const sequence=[]
    const click=()=>mobile?p.touchscreen.tap(195,295):p.mouse.click(683,96)
    // Force coverage of all shapes on desktop. Leave touch draws genuinely random.
    const rolls=[.01,.12,.55,.96]
    for(let i=0;i<(mobile?10:rolls.length);i++){
      if(!mobile) await p.evaluate(roll=>{
        const canvas=document.querySelector('#stage')
        canvas.addEventListener('pointerup',()=>{
          const original=Math.random
          Math.random=()=>roll
          canvas.addEventListener('pointerup',()=>{Math.random=original},{once:true})
        },{once:true,capture:true})
      },rolls[i])
      await click()
      await p.waitForFunction(()=>window.wishes.time>=2.4)
      await click()
      const state=await p.evaluate(()=>window.wishes)
      assert.equal(state.positions.length,i+1)
      assert.equal(state.colors.length,i+1)
      const id=signatures.findIndex(s=>['positions','colors'].every(key=>
        s[key].every((v,k)=>Math.abs(v-state[key][i][k])<.0001)))
      assert.ok(id>=0,'unknown shape or palette')
      assert.notEqual(sequence.at(-1),labels[id])
      if(!mobile) assert.equal(id,i)
      if(!sequence.includes(labels[id])) await p.screenshot({
        path:'.test-output/random-'+(mobile?'mobile-':'')+labels[id]+'.jpg',quality:94})
      sequence.push(labels[id])
      await p.waitForFunction(()=>window.wishes.time===0)
    }
    console.log('PASS',mobile?'random touch':'controlled mouse',sequence.join(' -> '))
    await p.close()
  }
  assert.deepEqual(errors,[])
}finally{
  console.log({errors})
  await browser.close()
}
