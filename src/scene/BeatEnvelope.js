// Rising-edge detector shared by the live analyser and offline decoded PCM.
// All hold/release times are media time, not RAF or wall-clock time.
export function beatClock(){
  let last=-1,base=0,peak=-1,previous=0
  const reset=()=>{last=peak=-1;base=previous=0}
  function sample(at,power){
    if(at<last||at-last>.32)reset()
    const dt=last<0?1/60:at-last
    if(dt<=0)return envelope(at)
    if(power>.16&&power>base*1.42+.055&&power-previous>.025&&at-peak>.235)peak=at
    base+=(power-base)*(1-Math.exp(-dt*5.2))
    previous=power;last=at
    return envelope(at)
  }
  function envelope(at){
    const d=at-peak
    return d<0||d>.28?0:Math.min(1,d/.038)*Math.exp(-Math.max(0,d-.04)*14)
  }
  return {reset,sample}
}

// Analyse the final looped, faded audio exactly once before muxing. Keep stereo
// energy separate, so opposite polarities cannot erase a bass drum.
export function beatEnvelope(buffer){
  const hz=60,rate=buffer.sampleRate,n=Math.ceil(buffer.length*hz/rate)
  const channels=Array.from({length:Math.min(2,buffer.numberOfChannels)},(_,i)=>buffer.getChannelData(i))
  const energy=new Float32Array(n)
  for(const channel of channels){
    let a=0,b=0
    const hi=1-Math.exp(-2*Math.PI*300/rate),lo=1-Math.exp(-2*Math.PI*40/rate)
    for(let i=0;i<channel.length;i++){
      a+=hi*(channel[i]-a);b+=lo*(channel[i]-b)
      energy[Math.floor(i*hz/rate)]+=(a-b)**2
    }
  }
  const clock=beatClock(),pulse=new Float32Array(n),beat=new Float32Array(n)
  let level=0
  for(let i=0;i<n;i++){
    const rms=Math.sqrt(energy[i]*hz/(rate*channels.length))
    const power=Math.min(1,rms*6.5)
    beat[i]=clock.sample(i/hz,power)
    const target=.17*power
    level+=(target-level)*(target>level?.23:.085)
    pulse[i]=level
  }
  return at=>{
    const i=Math.max(0,Math.min(n-1,Math.round(at*hz)))
    return {pulse:pulse[i],beat:beat[i]}
  }
}
