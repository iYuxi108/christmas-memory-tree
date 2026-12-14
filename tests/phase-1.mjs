import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3, Matrix4 } from 'three'
import { chromium } from 'playwright-core'
import { sampleParticles } from './sampleParticles.mjs'
import { CameraControls } from '../src/scene/CameraControls.js'
import { ChristmasTree } from '../src/scene/ChristmasTree.js'
import { decorations } from '../src/scene/Decorations.js'
import { disposeTree } from '../src/utils/helpers.js'

const tree=new ChristmasTree({time:{value:0},height:{value:768}},{particles:27000,modest:false})
const lights=tree.foliage.children.find(o=>o.isPoints)
assert.equal(lights.geometry.attributes.position.count,27000+1700)
assert.ok(lights.material.defines.TREE_PARTICLES)
assert.ok(!tree.ribbon.children.find(o=>o.isPoints).material.defines.TREE_PARTICLES)
tree.update(1.9,0)
const peak=tree.foliage.scale.clone()
tree.update(5.7,0)
assert.ok(peak.x>1 && peak.y>1 && peak.x<1.01)
assert.ok(tree.foliage.scale.x<1 && tree.foliage.scale.y<1 && tree.foliage.scale.x>.99)
console.log('PASS tree particle count, separate shader and breathing extrema')

// Project the actual box and ribbon corners, plus a ring around the lowest branches.
const gifts=decorations()
const bounds=[]
const matrix=new Matrix4()
for(const mesh of gifts.children){
  if(mesh.geometry.type!=='BoxGeometry') continue
  for(let i=0;i<mesh.count;i++){
    mesh.getMatrixAt(i,matrix)
    for(const x of [-.5,.5]) for(const y of [-.5,.5]) for(const z of [-.5,.5])
      bounds.push(new Vector3(x,y,z).applyMatrix4(matrix))
  }
}
assert.ok(bounds.length>0)
for(let i=0;i<96;i++){
  const a=i*Math.PI/48
  bounds.push(new Vector3(4.9*Math.sin(a),0,4.9*Math.cos(a)))
}
const camera=new PerspectiveCamera(31,1,.1,180)
const controls=new CameraControls(new EventTarget(),null,camera)
const vertex=new Vector3()
const star=tree.star.children[0].geometry.attributes.position
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome',
  args:['--enable-unsafe-swiftshader']})
try {
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error') errors.push(m.text())})
  await page.goto(process.env.TEST_URL || 'http://localhost:5173/',{waitUntil:'networkidle'})
  await page.waitForSelector('nav [data-add]:enabled')
  assert.equal(await page.isVisible('#problem'),false)
  const result=await page.evaluate(sampleParticles,{
    source:lights.material.vertexShader,
    params:Array.from(lights.geometry.attributes.params.array.subarray(0,27000*3))
  })
  console.log('Tree shader sample',result)
  assert.equal(result.error,0)
  assert.ok(result.moved>7000 && result.moved<10000)
  assert.ok(result.min>.65 && result.min<.7 && result.max>.97 && result.max<=1)
  assert.ok(result.changed>26000)
  for(const [width,height] of [[1366,768],[1920,1080],[1280,720],[1024,768],[768,1024],[390,844],[844,390],[320,568],[568,320]]){
    await page.setViewportSize({width,height})
    await page.waitForFunction(()=>document.querySelector('canvas').clientHeight===innerHeight)
    const bar=await page.locator('footer nav').boundingBox()
    camera.aspect=width/height
    camera.updateProjectionMatrix()
    controls.resize(camera,width,height,bar.y)
    let top=height,bottom=height,side=width
    function check(p){
      vertex.copy(p).project(camera)
      top=Math.min(top,(1-vertex.y)*height/2)
      bottom=Math.min(bottom,bar.y-(1-vertex.y)*height/2)
      side=Math.min(side,(1-Math.abs(vertex.x))*width/2)
    }
    for(const pitch of [.008,.078,.288,.41]) for(const zoom of [.01,1,10]){
      controls.target.pitch=pitch
      controls.setZoom(zoom)
      for(let i=0;i<36;i++){
        controls.target.angle=i*Math.PI/18
        controls.update(camera,10)
        camera.updateMatrixWorld()
        tree.update(i,controls.angle)
        tree.star.updateMatrixWorld()
        for(const p of bounds) check(p)
        for(let j=0;j<star.count;j++){
          vertex.fromBufferAttribute(star,j).applyMatrix4(tree.star.matrixWorld)
          check(vertex)
        }
      }
    }
    console.log(width+'x'+height, 'minimum CSS px above star / above toolbar / sides',
      ...[top,bottom,side].map(n=>n.toFixed(1)))
    assert.ok(top>3 && bottom>3 && side>3)
    controls.reset()
    controls.update(camera,10)
    assert.ok(Math.abs(controls.zoom-1)<1e-6 && Math.abs(controls.pitch-.078)<1e-6)
  }
  assert.deepEqual(errors,[])
  console.log('PASS 3888 camera poses, reset, WebGL and console')
}finally{
  controls.dispose()
  disposeTree(tree)
  disposeTree(gifts)
  await browser.close()
}
