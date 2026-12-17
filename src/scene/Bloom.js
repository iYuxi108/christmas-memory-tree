import * as T from 'three'

// Linear HDR when supported, separable blur at three resolutions.
const vertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }`
const blur = `
  varying vec2 vUv;
  uniform sampler2D inputMap;
  uniform vec2 stepUV;
  uniform float threshold;
  vec3 tap(float x) {
    vec3 c = texture2D(inputMap, vUv + x * stepUV).rgb;
    return c * smoothstep(threshold,threshold+.4,max(max(c.r,c.g),c.b));
  }
  void main(){
    vec3 c = tap(0.) * .227027;
    c += (tap(1.384615) + tap(-1.384615)) * .316216;
    c += (tap(3.230769) + tap(-3.230769)) * .070270;
    gl_FragColor=vec4(c,1.);
  }`
const finish = `
  varying vec2 vUv;
  uniform sampler2D inputMap, smallGlow, medGlow, wideGlow;
  void main() {
    vec3 c = texture2D(inputMap,vUv).rgb;
    vec3 glow = texture2D(smallGlow,vUv).rgb*.34
              + texture2D(medGlow,vUv).rgb*.42
              + texture2D(wideGlow,vUv).rgb*.57;
    c += glow * vec3(1.,.86,.65);
    c = min(c,vec3(.72)) + .28 * (1.-exp(-max(c-.72,0.) * 3.57));
    gl_FragColor = vec4(c, 1.);
    #include <colorspace_fragment>
    float grain = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
    gl_FragColor.rgb += (grain - .5) / 255.;
  }`

export class Bloom {
  constructor(renderer, modest) {
    this.renderer = renderer
    this.modest = modest
    const hdr = renderer.extensions.has('EXT_color_buffer_float')
    this.type = hdr ? T.HalfFloatType : T.UnsignedByteType
    this.target = new T.WebGLRenderTarget(1,1,{ type:this.type })
    this.levels = Array.from({ length:3 }, () => {
      const a = new T.WebGLRenderTarget(1,1,{ type:this.type, depthBuffer:false })
      return [a, a.clone()]
    })
    this.camera = new T.Camera()
    this.threshold = hdr ? 1.02 : .75
    const shader = (fragmentShader, uniforms) =>
      new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest:false, depthWrite:false })
    this.blur = shader(blur, {inputMap:{value:null}, stepUV:{value:new T.Vector2()}, threshold:{value:0}})
    this.composite = shader(finish, {
      inputMap:{value:this.target.texture},
      smallGlow:{value:this.levels[0][1].texture},
      medGlow:{value:this.levels[1][1].texture},
      wideGlow:{value:this.levels[2][1].texture},
    })
    this.quad = new T.Mesh(new T.PlaneGeometry(2,2), this.blur)
    this.quad.frustumCulled = false
  }
  resize(w,h,level=2) {
    this.target.setSize(w,h)
    let scale = level===0 ? 4 : (this.modest?3:2)+(2-level)*.75
    for (const pair of this.levels) {
      for (const rt of pair) rt.setSize(Math.max(1, Math.round(w/scale)),Math.max(1, Math.round(h/scale)))
      scale *= 2.6
    }
  }
  render(scene, camera) {
    const r = this.renderer
    r.setRenderTarget(this.target)
    r.render(scene,camera)
    const u = this.blur.uniforms
    this.quad.material = this.blur
    let src = this.target
    for (const [a,b] of this.levels) {
      u.inputMap.value = src.texture
      u.stepUV.value.set(1/a.width,0)
      u.threshold.value = src === this.target ? this.threshold : -1
      r.setRenderTarget(a)
      r.render(this.quad, this.camera)
      u.inputMap.value = a.texture
      u.stepUV.value.set(0,1/b.height)
      u.threshold.value = -1
      r.setRenderTarget(b)
      r.render(this.quad,this.camera)
      src = b
    }
    r.setRenderTarget(null)
    this.quad.material = this.composite
    r.render(this.quad,this.camera)
  }
  dispose() {
    this.target.dispose()
    for (const pair of this.levels) pair.forEach(rt => rt.dispose())
    this.quad.geometry.dispose()
    this.blur.dispose()
    this.composite.dispose()
  }
}
