import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import budget from './budget.json' with {type:'json'}

const url=process.env.TEST_URL || 'http://localhost:4173/christmas-memory-tree/'
const max=Number(process.env.JS_BUDGET ?? budget.maxInitialJSBytes)
// The hosted runner has no GPU. Opt into its local software WebGL renderer
// only for our own loopback release build, never for an external website.
const soft=process.env.CI==='true'&&['localhost','127.0.0.1'].includes(new URL(url).hostname)
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome',
  args:soft?['--use-angle=swiftshader','--enable-unsafe-swiftshader']:[]})
console.log('Chrome',browser.version(),url,'1366x768 DPR 1')
try{
  for(let n=0;n<Number(process.env.RUNS||1);n++) for(const tier of ['high','low']){
    const page=await browser.newPage({viewport:{width:1366,height:768},deviceScaleFactor:1,serviceWorkers:'block'})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error') errors.push(m.text())})
    await page.addInitScript(()=>{
      window.prints=[]
      const proto=WebGL2RenderingContext.prototype, send=proto.texSubImage2D
      proto.texSubImage2D=function(...args){
        const image=args.at(-1), result=send.apply(this,args)
        if(image?.height===584 && image.width===448) window.prints.push(Math.round(performance.now()))
        return result
      }
    })
    assert.equal((await page.goto(url+'?benchmark='+tier)).status(),200)
    await page.waitForFunction(()=>prints.length>=9 && document.querySelector('#stage').dataset.calls)
    if(await page.isVisible('#skipIntro')) await page.click('#skipIntro')
    await page.waitForSelector('#skipIntro',{state:'hidden'})
    const result=await page.evaluate(async()=>{
      const canvas=document.querySelector('#stage'), gl=canvas.getContext('webgl2')
      const ext=gl.getExtension('WEBGL_debug_renderer_info')
      const times=[],calls=[]
      for(let i=0;i<=75;i++){
        const t=await new Promise(requestAnimationFrame)
        if(i>=15){times.push(t);calls.push(Number(canvas.dataset.calls))}
      }
      const frames=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b)
      const scripts=performance.getEntriesByType('resource').filter(e=>new URL(e.name).pathname.endsWith('.js'))
      return {gpu:ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),first:prints[0],width:canvas.width,
        scripts:scripts.map(e=>[e.name.split('/').pop(),e.responseStatus]),
        transfer:scripts.reduce((sum,e)=>sum+e.transferSize,0),
        body:scripts.reduce((sum,e)=>sum+e.encodedBodySize,0),
        calls:[Math.min(...calls),Math.max(...calls)],points:+canvas.dataset.points,p95:+frames[56].toFixed(2)}
    })
    console.log(JSON.stringify({run:n+1,tier,...result}))
    assert.deepEqual(errors,[])
    assert.ok(result.calls[0]>7 && result.body>0 && result.scripts.every(([name,status])=>/-[\w-]+\.js$/.test(name)&&status===200))
    assert.ok(result.body<=max,'initial JS over budget '+max)
    await page.close()
  }
}finally{await browser.close()}
