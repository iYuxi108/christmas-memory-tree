// Generate the two install icons from the project's original gold star silhouette.
import {chromium} from 'playwright-core'
import {writeFile} from 'node:fs/promises'
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'})
try{
  const page=await browser.newPage()
  for(const size of [192,512]){
    const png=await page.evaluate(size=>{
      const canvas=document.createElement('canvas')
      canvas.height=canvas.width=size
      const context=canvas.getContext('2d')
      context.scale(size/88,size/88)
      const sky=context.createRadialGradient(44,44,1,44,44,59)
      sky.addColorStop(0,'#284878');sky.addColorStop(1,'#060f24')
      context.fillStyle=sky;context.fillRect(0,0,88,88)
      context.translate(12,12)
      context.fillStyle='#ffd585';context.shadowColor='#edb556';context.shadowBlur=.06*size
      context.fill(new Path2D('M32 3 40 22 62 24 45 38 50 60 32 48 14 60 19 38 2 24 24 22Z'))
      context.fillStyle='#fffad4';context.shadowBlur=0
      context.fill(new Path2D('M32 3V33L14 60 19 38 32 33 2 24 24 22Z'))
      return canvas.toDataURL().split(',')[1]
    },size)
    await writeFile('public/pwa/icon-'+size+'.png',Buffer.from(png,'base64'))
  }
}finally{await browser.close()}
