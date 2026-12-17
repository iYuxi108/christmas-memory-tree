// Run the production vertex shader in isolation with a fixed model/view.
// Transform feedback separates individual drift from camera and group motion.
export function sampleParticles({source,params,probe=false}){
  const gl=document.createElement('canvas').getContext('webgl2')
  const program=gl.createProgram()
  function attach(type,code){
    const shader=gl.createShader(type)
    gl.shaderSource(shader,code)
    gl.compileShader(shader)
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program,shader)
    gl.deleteShader(shader)
  }
  // Match the GLSL aliases and built-ins supplied by Three.js.
  attach(gl.VERTEX_SHADER,`#version 300 es
    #define TREE_PARTICLES 1
    #define attribute in
    #define varying out
    in vec3 position;
    uniform mat4 projectionMatrix, modelViewMatrix;
    ${source}`)
  attach(gl.FRAGMENT_SHADER,`#version 300 es
    precision highp float;
    out vec4 color;
    void main(){color=vec4(1.);}`)
  gl.transformFeedbackVaryings(program,['gl_Position','opacity'],gl.INTERLEAVED_ATTRIBS)
  gl.linkProgram(program)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  const identity=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1])
  for(const name of ['projectionMatrix','modelViewMatrix'])
    gl.uniformMatrix4fv(gl.getUniformLocation(program,name),false,identity)
  const input=gl.createBuffer(), output=gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER,input)
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(params),gl.STATIC_DRAW)
  const loc=gl.getAttribLocation(program,'params')
  gl.enableVertexAttribArray(loc)
  gl.vertexAttribPointer(loc,3,gl.FLOAT,false,0,0)
  gl.vertexAttrib3f(gl.getAttribLocation(program,'position'),0,0,-1)
  const count=params.length/3
  gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER,0,output)
  gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER,count*20,gl.DYNAMIC_READ)
  gl.enable(gl.RASTERIZER_DISCARD)
  function sample(time){
    gl.uniform1f(gl.getUniformLocation(program,'time'),time)
    gl.beginTransformFeedback(gl.POINTS)
    gl.drawArrays(gl.POINTS,0,count)
    gl.endTransformFeedback()
    const data=new Float32Array(count*5)
    gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER,0,data)
    return data
  }
  if(probe){
    function take(intro,wish,strength,step){
      const set=(key,v)=>gl.uniform1f(gl.getUniformLocation(program,key),v)
      set('flowStrength',strength)
      // Reach the same absolute phase from different preceding time steps.
      set('remaining',intro+step);set('wishTime',Math.max(0,wish-step));sample(2-step)
      set('remaining',intro);set('wishTime',wish)
      return sample(2)
    }
    const gap=(a,b)=>a.reduce((m,n,i)=>Math.max(m,Math.abs(n-b[i])),0)
    const phases=[[6.2,0],[4.8,0],[0,1.1],[0,2.7],[0,4.1],[0,5.35],[0,0]]
    return phases.map(([intro,wish])=>{
      const a=take(intro,wish,1,1/30),b=take(intro,wish,1,1/120)
      const base=take(intro,wish,0,1/30),low=take(intro,wish,.55,1/30)
      return {intro,wish,stepError:gap(a,b),flow:gap(a,base),low:gap(low,base)}
    })
  }
  const a=sample(0),b=sample(2)
  let moved=0,min=1,max=0,changed=0
  for(let i=0;i<a.length;i+=5){
    if(Math.hypot(a[i]-b[i],a[i+1]-b[i+1],a[i+2]-b[i+2])>.00001) moved++
    min=Math.min(min,a[i+4])
    max=Math.max(max,a[i+4])
    if(Math.abs(a[i+4]-b[i+4])>.00001) changed++
  }
  gl.deleteBuffer(input)
  gl.deleteBuffer(output)
  gl.useProgram(null)
  gl.deleteProgram(program)
  return {moved,min,max,changed,error:gl.getError()}
}
