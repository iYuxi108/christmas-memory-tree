// Paths follow the two words and the flourish on the original greeting artwork.
// Use their lengths as a pen clock, keeping the original lettering at every size.
const strokes=[
  'M146 185 L152 156 M295 145 C250 233 161 151 253 101 Q308 64 391 82 Q271 254 207 268 C136 280 183 170 249 205 M391 82 Q356 114 341 229 Q430 101 500 69 C433 118 353 309 450 257',
  'M445 197 C549 143 450 132 441 202 S529 166 528 137 Q512 150 535 168 L512 208 Q506 248 584 141 Q567 146 590 170 L574 205 Q565 248 648 155 L624 202 Q615 246 694 153 Q571 376 492 317 Q450 258 643 224 C803 190 732 310 661 279 M754 190 L789 207',
  'M248 217 C209 166 118 224 224 274 C352 221 183 394 54 370 C-3 354 45 245 144 268 Q207 289 249 257 C96 271 24 487 125 472 Q182 474 259 337',
  'M219 434 C276 339 314 238 362 258 Q405 286 255 352 L225 431 Q332 298 278 405 Q258 477 347 339 Q325 345 356 371 L339 412 Q323 460 414 358 L383 411 Q376 457 451 355 M422 330 L423 329 M466 360 C474 327 432 344 447 383 Q472 444 420 422 Q404 398 481 398 L541 296 M493 345 L565 342 M531 308 Q410 524 550 354 L520 429 Q615 292 569 406 L563 426 Q673 292 625 405 Q608 457 679 365',
  'M717 365 C685 328 628 433 674 416 L729 355 Q640 498 772 343 C815 314 779 327 767 363 Q804 442 741 444 Q701 425 803 389 M872 287 L816 396 M810 410 L811 410',
  'M218 530 C127 454 376 451 449 492 S727 554 690 478 Q659 429 484 489 T315 505'
]
export class GreetingTrace {
  constructor(header){
    this.title=header.querySelector('img')
    this.text=header.querySelector('p')
    this.title.style.opacity=0
    this.text.style.opacity=0
    this.canvas=document.createElement('canvas')
    this.canvas.width=900
    this.canvas.height=600
    this.canvas.setAttribute('aria-hidden','true')
    this.ctx=this.canvas.getContext('2d')
    this.title.after(this.canvas)
    this.length=0
    this.paths=strokes.map(d=>{
      const path=document.createElementNS('http://www.w3.org/2000/svg','path')
      path.setAttribute('d',d)
      const start=this.length
      this.length+=path.getTotalLength()
      return {path,start,end:this.length}
    })
    const mask=document.createElement('canvas')
    mask.width=900
    mask.height=600
    this.mask=mask.getContext('2d')
    this.distance=0
    header.style.visibility=''
  }

  draw(progress,caption){
    this.text.style.opacity=caption
    if(!progress || !this.title.complete || !this.title.naturalWidth || !this.ctx || !this.mask) return
    if(progress===1){
      this.title.style.opacity=1
      this.canvas.hidden=true
      return
    }
    const end=this.length*progress
    const mask=this.mask
    mask.beginPath()
    let tip
    // Stamp overlapping circles instead of joining unrelated pen strokes.
    while(this.distance<end){
      const stroke=this.paths.find(s=>this.distance<s.end)
      tip=stroke.path.getPointAtLength(this.distance-stroke.start)
      mask.moveTo(tip.x+30,tip.y)
      mask.arc(tip.x,tip.y,30,0,Math.PI*2)
      this.distance+=5
    }
    mask.fill()
    const ctx=this.ctx
    ctx.clearRect(0,0,900,600)
    ctx.drawImage(mask.canvas,0,0)
    ctx.globalCompositeOperation='source-in'
    ctx.drawImage(this.title,0,0,900,600)
    ctx.globalCompositeOperation='source-over'
    if(tip && progress<1){
      const glow=ctx.createRadialGradient(tip.x,tip.y,0,tip.x,tip.y,39)
      glow.addColorStop(0,'#ffffff')
      glow.addColorStop(.2,'#ffdb82')
      glow.addColorStop(1,'#ffc45000')
      ctx.fillStyle=glow
      ctx.fillRect(tip.x-40,tip.y-40,80,80)
    }
  }
  dispose(){
    this.title.style.opacity=''
    this.text.style.opacity=''
    this.canvas.remove()
  }
}
