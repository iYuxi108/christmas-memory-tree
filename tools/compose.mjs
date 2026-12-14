import { writeFileSync } from 'node:fs'

// Original looping music-box miniature in 6/8. The tail of each voice wraps
// to the start so that no cut occurs at the loop seam.
const rate=24000, beat=.42
const bars=[
  [48,55,64,67,72,76],[43,55,62,71,74,71],[45,52,60,69,72,76],[41,53,60,69,67,64],
  [38,50,57,65,69,72],[43,55,62,71,74,79],[40,52,59,76,74,71],[45,52,60,69,72,76],
  [41,48,57,77,76,72],[36,48,55,67,72,76],[38,45,53,69,72,77],[43,50,59,74,71,67],
  [45,52,60,64,69,72],[40,52,59,67,71,76],[41,53,60,72,69,65],[43,50,59,67,62,71],
]
const n=Math.round(rate*bars.length*6*beat)
const output=new Float32Array(n)
function note(midi,at,vol) {
  const freq=440*2**((midi-69)/12)
  for(let i=0;i<rate*4;i++){
    const t=i/rate, p=Math.PI*2*t*freq
    const tone=Math.sin(p)+.24*Math.sin(2.004*p)+.09*Math.sin(3.01*p)*Math.exp(-4*t)
    const env=(1-Math.exp(-t*74))*Math.exp(-(midi<60?1.65:2.35)*t)
    output[(at+i)%n]+=vol*tone*env
  }
}
bars.forEach((chord,b)=>{
  const start=b*6*beat
  for(const [offset,index,volume] of [[0,0,.24],[0,3,.29],[1,1,.13],[2,2,.17],[3,4,.25],[4,1,.105],[5,5,.17]]){
    const at=Math.round((offset*beat+start)*rate)
    note(chord[index],at,volume)
    note(chord[index],at+Math.round(.32*rate),volume*.15)
    if(index===3) note(chord[index]+12,at,.055)
  }
})
const wav=Buffer.alloc(44+n*2)
wav.write('RIFF')
wav.writeUInt32LE(36+n*2,4)
wav.write('WAVEfmt ',8)
wav.writeUInt32LE(16,16)
wav.writeUInt16LE(1,20)
wav.writeUInt16LE(1,22)
wav.writeUInt32LE(rate,24)
wav.writeUInt32LE(rate*2,28)
wav.writeUInt16LE(2,32)
wav.writeUInt16LE(16,34)
wav.write('data',36)
wav.writeUInt32LE(n*2,40)
output.forEach((x,i)=>wav.writeInt16LE(Math.round(30000*Math.tanh(x)),44+i*2))
writeFileSync(new URL('../public/assets/music/winter.wav',import.meta.url),wav)
