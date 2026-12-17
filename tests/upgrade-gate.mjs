// Run each upgrade gate independently. Vite is local, ephemeral and never shared on the LAN.
import {createServer,preview} from 'vite'
import {spawn} from 'node:child_process'
import {mkdirSync,writeFileSync,appendFileSync} from 'node:fs'
import {resolve} from 'node:path'
const [stage,...suite]=process.argv.slice(2)
if(!/^\d+(?:-[\w-]+)?$/.test(stage)) throw Error('stage required')
mkdirSync('.test-output/upgrade',{recursive:true})
const logFile=resolve('.test-output/upgrade/'+stage+'.log')
writeFileSync(logFile,new Date().toISOString()+'\n')
function log(s){process.stdout.write(s); appendFileSync(logFile,s)}
const base='/christmas-memory-tree/'
const host='127.0.0.1'
let dev,prod
const results=[]
function run(command,env={},expectedFail=false){
  return new Promise((resolveRun,reject)=>{
    log('\n# '+command+'\n')
    const t=Date.now()
    const proc=spawn(command,{shell:true,windowsHide:true,env:{...process.env,...env}})
    let message=''
    for(const out of [proc.stdout,proc.stderr]) out.on('data',data=>{
      const str=data.toString()
      log(str);message+=str
    })
    proc.on('error',reject)
    proc.on('exit',code=>{
      const pass=expectedFail ? code!==0 && /initial JS over budget/.test(message) : code===0
      const result={command,code,elapsed:Math.round((Date.now()-t)/1000),expectedFail,pass}
      results.push(result); log('\n'+JSON.stringify(result)+'\n')
      resolveRun(pass)
    })
  })
}
try{
  if(!await run('npm run build')) throw Error('build failed')
  dev=await createServer({server:{host,port:15173,strictPort:true}})
  await dev.listen()
  prod=await preview({base,preview:{host,port:14173,strictPort:true}})
  const devURL='http://'+host+':15173/',prodURL='http://'+host+':14173'+base
  for(const url of [devURL,prodURL]){
    const res=await fetch(url)
    if(!res.ok || !(await res.text()).includes('id="stage"')) throw Error('Invalid entry '+url)
    log('HTTP '+res.status+' '+url+'\n')
  }
  for(const arg of suite){
    if(!/^[-\w:]+$/.test(arg)) throw Error('Invalid test')
    const primary=['performance','overbudget','offline'].includes(arg)
    const command=arg==='smoke'?'npm test':arg.startsWith('test:')?'npm run '+arg:'node tests/'+(arg==='overbudget'?'performance':arg)+'.mjs'
    const env={TEST_URL:primary?prodURL:devURL, PROD_URL:prodURL}
    if(arg==='performance') env.RUNS=process.env.RUNS || '3'
    if(arg==='overbudget') env.JS_BUDGET='1'
    await run(command,env,arg==='overbudget')
  }
}finally{
  await dev?.close()
  await prod?.close()
  log('\nRESULT '+JSON.stringify(results)+'\n')
  if(results.some(r=>!r.pass)) process.exitCode=1
}
