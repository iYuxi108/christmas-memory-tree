import winterUrl from '../images/winter.webp'
import { STAR_Y, INTRO_DURATION } from './sceneConfig.js'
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
      uniform float time,remaining,starGlow,musicPulse,starBeat;
      void main(){
        float r=length(v), a=atan(v.y,v.x);
        float breath=.5+.5*sin(time*1.32);
        float rays=pow(abs(cos(a*4.)),110.)*.52
                  +pow(abs(cos(a*11.+.15*time)),58.)*.16;
        float halo=(.44+.18*breath)*exp(-r*6.8);
        float light=halo+rays*(.8+.4*breath)*exp(-r*4.8);
        light*=(1.-smoothstep(2.32,2.92,remaining))*(1.+.9*exp(-abs(remaining-2.38)*5.));
        gl_FragColor=vec4(vec3(1.5,.61,.105)*light*starGlow*(1.+min(.14,musicPulse)+.42*starBeat)*(1.-smoothstep(.5,.95,r)),1.);
      }`,
  }))
  flare.position.set(0,STAR_Y,0)
  return flare
}

export function winterSky(scene,{time,remaining,dissolve},modest) {
  const map = new T.TextureLoader().load(winterUrl)
  map.colorSpace=T.SRGBColorSpace
  const uniforms={ map:{value:map}, aspect:{value:1}, shift:{value:0}, time,remaining,dissolve }
  const sky = new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms, depthTest:false, depthWrite:false, defines:modest ? {SIMPLE_SKY:1} : {},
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
      uniform float aspect,shift,time,remaining,dissolve;
      varying vec2 v;
      varying float ground;
      // Fine vertical rays drift at a different speed from the lower folds.
      vec3 aurora(vec2 uv) {
        if(uv.y<.51) return vec3(0.);
        float x=(uv.x-.5+shift)*clamp(aspect,1.,2.3);
        float t=.18*time;
        float fold=sin(5.6*x+t)+.36*sin(14.*x-t*1.3);
        float base=.655+.063*fold+.018*sin(22.*x+fold+t);
        float h=uv.y-base;
        float u=x+.041*fold+.045*t-.12*h;
        float streak=.58+.22*sin(119.*u+sin(48.*x+t));
        #ifndef SIMPLE_SKY
          streak+=.13*sin(251.*u-t)+.07*sin(411.*u+1.7*t);
        #endif
        float veil=smoothstep(-.034,.032,h)*exp(-max(h,0.)*11.);
        float edge=exp(-abs(h)*61.);
        float strength=(.69+.31*sin(8.*x-t+fold))*smoothstep(.51,.59,uv.y);
        strength*=1.-smoothstep(.84,1.,uv.y);
        // The wide crop includes foreground pines and the gold lettering.
        float wide=smoothstep(.65,1.35,aspect);
        float sides=smoothstep(.30,.51,abs(uv.x-.5));
        float title=(1.-smoothstep(.21,.34,uv.x))*smoothstep(.60,.79,uv.y);
        strength*=1.-wide*max(.92*sides,.76*title);
        vec3 tint=mix(vec3(.022,.23,.16),vec3(.025,.066,.205),
                      smoothstep(-.04,.2,h+.04*sin(8.*x+t)));
        return strength*tint*(veil*streak+edge*.28);
      }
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
        c*=1.-.93*smoothstep(3.1,${INTRO_DURATION},remaining);
        c+=aurora(v)*(1.-smoothstep(2.3,5.8,remaining));
        c*=1.-.40*dissolve;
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
  const flare=starburst(uniforms)
  scene.add(new T.HemisphereLight(0xffe1c3,0xca8757,.66),key,edge,treeLight,flare)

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
      uniform float time,remaining,dissolve;
      uniform vec2 nebula;
      void main(){
        float r=length(v);
        float noise=fract(123.4*sin(dot(floor(v*45.), vec2(12.45,7.45))));
        float variation=.63+.36*noise+.12*sin(v.y*79.+noise+time*.55);
        float light=(.45*exp(-pow(abs(r-3.),2.)*.32)+.12*exp(-r*.18));
        light+=.54*exp(-abs(v.x)*.83-abs(v.y)*.14);
        light*=1.-smoothstep(1.95,3.65,remaining);
        light*=(1.-.65*dissolve)*(1.-nebula.x);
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
  const sparks=sparkles(dots,uniforms)
  scene.add(sparks)
  return {flare,floor,sparks}
}
