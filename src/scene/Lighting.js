import winterUrl from '../images/winter.webp'
import * as T from 'three'
import { lightData, sparkles } from './ChristmasTree.js'
import { random, TAU } from '../utils/helpers.js'

function starburst(uniforms) {
  const flare = new T.Mesh(new T.PlaneGeometry(5.8,5.8), new T.ShaderMaterial({
    uniforms, blending:T.AdditiveBlending, depthWrite:false, transparent:true,
    vertexShader:`
      varying vec2 v;
      void main(){
        v=uv*2.-1.;
        vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);
        p.xy+=position.xy;
        p.z-=.38;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 v;
      uniform float time;
      void main(){
        float r=length(v), a=atan(v.y,v.x);
        float rays=pow(abs(cos(a*6.)),86.) + pow(abs(cos(a*13.+.1*time)),36.)*.24;
        rays += pow(abs(cos(a*37.+.17*time)),14.)*.13;
        float light=(.65+sin(time*1.6)*.12)*exp(-r*7.8);
        light += rays*exp(-r*4.);
        gl_FragColor=vec4(vec3(1.7,.59,.072)*light*(1.-smoothstep(.66,1.,r)),1.);
      }`,
  }))
  flare.position.set(0,8.02,0)
  return flare
}

export function winterSky(scene) {
  const map = new T.TextureLoader().load(winterUrl)
  map.colorSpace=T.SRGBColorSpace
  const uniforms={ map:{value:map}, aspect:{value:1}, shift:{value:0} }
  const sky = new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms, depthTest:false, depthWrite:false,
    vertexShader:`
      varying vec2 v;
      varying float ground;
      void main(){
        v=uv;
        vec4 foot=projectionMatrix*viewMatrix*vec4(0.,0.,0.,1.);
        ground=clamp(.5+.5*foot.y/foot.w,.1,.49);
        gl_Position=vec4(position.xy,1.,1.);
      }`,
    fragmentShader:`
      uniform sampler2D map;
      uniform float aspect,shift;
      varying vec2 v;
      varying float ground;
      void main(){
        vec2 p=v-.5;
        // Align the projected trunk with the snow, keeping both texture edges in view.
        float anchor=ground-.055;
        float y=v.y<anchor ? .095*v.y/anchor : v.y+.15-ground;
        if(v.y>.58) y=mix(.73-ground,1.,(v.y-.58)/.42);
        vec2 tex=vec2(.5+p.x*clamp(aspect/1.39,.56,.99)+shift,y);
        vec3 c=texture2D(map,tex).rgb;
        c*=.84+.16*smoothstep(.3,.7,v.y);
        c+=vec3(.081,.028,.006)*exp(-length(vec2(p.x*aspect,p.y+.12))*5.);
        c+=vec3(.038,.012,.004)*exp(-length(vec2(p.x*aspect,p.y+.29))*3.);
        gl_FragColor=vec4(c,1.);
      }`,
  }))
  sky.frustumCulled=false
  sky.renderOrder=-100
  scene.add(sky)
  return uniforms
}

export function addLighting(scene,uniforms) {
  const key=new T.DirectionalLight(0xffe2b8,1.56)
  key.position.set(-4,8,5)
  const edge=new T.DirectionalLight(0xffb545,2.1)
  edge.position.set(2,5,-4)
  const treeLight=new T.PointLight(0xff9425,32,10,1.6)
  treeLight.position.set(0,1.8,1)
  scene.add(new T.HemisphereLight(0xffe1c3,0xca8757,.66),key,edge,treeLight,starburst(uniforms))

  // Low pools of reflected light and particles scattered across the snow.
  const floor=new T.Mesh(new T.PlaneGeometry(19,17),new T.ShaderMaterial({
    transparent:true, depthWrite:false, blending:T.AdditiveBlending, uniforms,
    vertexShader:`
      varying vec2 v;
      void main() {
        v=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 v;
      uniform float time;
      void main(){
        float r=length(v);
        float noise=fract(123.4*sin(dot(floor(v*45.), vec2(12.45,7.45))));
        float variation=.63+.36*noise+.12*sin(v.y*79.+noise+time*.55);
        float light=(.45*exp(-pow(abs(r-3.),2.)*.32)+.12*exp(-r*.18));
        light+=.54*exp(-abs(v.x)*.83-abs(v.y)*.14);
        gl_FragColor=vec4(vec3(1.,.365,.054)*variation*light*(1.-smoothstep(5.,8.,r)),1.);
      }`,
  }))
  floor.rotation.x=-Math.PI/2
  floor.renderOrder=-2
  scene.add(floor)
  const dots=lightData(908), rng=random(814)
  for(let i=0;i<1750;i++){
    const a=TAU*rng(), r=2+rng()**2*4.8
    dots.dot(Math.sin(a)*r,rng()*.05,Math.cos(a)*r,.03+rng()*.11,(7-r)*rng()*.45)
  }
  scene.add(sparkles(dots,uniforms))
}
