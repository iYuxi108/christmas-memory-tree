import assert from 'node:assert/strict'
import {readFile,readdir} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {join} from 'node:path'

const fixed=new Map([
  ['index.html',null],['sw.js',null],['third-party-notices.txt',null],
  ['three-LICENSE.txt','vendor/three/LICENSE'],
  ['mediabunny-LICENSE.txt','node_modules/mediabunny/LICENSE'],
  ...['star.svg','demo.mp4','assets/music/winter.wav','pwa/tree.webmanifest',
    'pwa/icon-192.png','pwa/icon-512.png'].map(p=>[p,'public/'+p])
])
const read=p=>readFile(join('dist',p))
const sha=b=>createHash('sha256').update(b).digest('hex')
async function files(dir,base=''){
  const result=[]
  for(const item of await readdir(dir,{withFileTypes:true})){
    const name=base+item.name
    if(item.isDirectory())result.push(...await files(join(dir,item.name),name+'/'))
    else if(item.isFile())result.push(name)
    else assert.fail('Unexpected release entry: '+name)
  }
  return result
}
const listing=await files('dist')
const seen=new Set(listing)
const imageCount=new Set(),scriptCount=[]
for(const name of listing){
  if(fixed.has(name)){
    const src=fixed.get(name)
    if(src)assert.equal(sha(await read(name)),sha(await readFile(src)),name)
    continue
  }
  const art=/^assets\/((?:0[1-9])|(?:greeting|winter))-[\w-]+\.webp$/.exec(name)
  if(art){
    const asset=art[1]
    assert.equal(sha(await read(name)),
      sha(await readFile('src/images/'+(asset.length===2?'examples/':'')+asset+'.webp')),name)
    assert.ok(!imageCount.has(asset),name)
    imageCount.add(asset)
    continue
  }
  assert.match(name,/^assets\/(?:index|main|three|StoryVideo|photo-thumbnail)-[\w-]+\.(?:js|css)$/,name)
  assert.doesNotMatch(await read(name).then(String),/@huggingface|onnxruntime|huggingface\.co|ort-wasm|albumarchive|phototags/i,name)
  scriptCount.push(name)
}
for(const name of fixed.keys())assert.ok(seen.has(name),name)
assert.equal(imageCount.size,11)
assert.ok(scriptCount.length>=5)
const page=await read('index.html').then(String)
assert.doesNotMatch(page,/tagsOpen|tagDialog|archiveTitle|zipRestore|installApp|安装到设备|手动标签|备份与恢复/)
const entry=/src="\.\/(assets\/index-[\w-]+\.js)"/.exec(page)
assert.ok(entry&&seen.has(entry[1]),'Missing relative JS entry')
const sw=await read('sw.js').then(String)
const rev=/const revision='([a-f0-9]{16})'/.exec(sw)
assert.ok(rev,'Missing revisioned offline cache')
const shell=JSON.parse(sw.split('const shell=new Set(')[1].split('.map(')[0])
assert.ok(shell.includes('index.html')&&shell.includes(entry[1]))
assert.ok(shell.every(name=>seen.has(name)&&!name.includes('..')))
const integrity=JSON.parse(/^const integrity=(.+)$/m.exec(sw)[1])
assert.deepEqual(Object.keys(integrity).sort(),[...shell].sort())
for(const name of shell)assert.equal(integrity[name],'sha256-'+createHash('sha256').update(await read(name)).digest('base64'),name)
assert.match(sw,/fetch\(request,\{cache:'no-store',signal:controller\.signal\}\)/)
assert.match(sw,/if\(landing\)event\.respondWith\(navigate\(req\)\)/)
assert.doesNotMatch(await read('third-party-notices.txt').then(String),/undefined/)
console.log('PASS public release allowlist, asset hashes, relative entry, scoped offline revision and notices',
  {files:listing.length,photoFixtures:imageCount.size,scripts:scriptCount.length,revision:rev[1]})
