const revision='__REVISION__'
const scope=self.registration.scope
const prefix='tree:'+scope+':'
const cacheName=prefix+revision
const shell=new Set(__SHELL__.map(path=>new URL(path,scope).href))
const integrity=__INTEGRITY__
const entry=new URL('index.html',scope).href
const navigationTimeout=3500

self.addEventListener('install',event=>{
  // A complete, verified snapshot or nothing. Do not promote a new index
  // paired with old hashed assets if Pages is midway through a rollout.
  const requests=[...shell].map(url=>new Request(url,{
    cache:'no-store',integrity:integrity[url.slice(scope.length)]
  }))
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(requests)))
})

function snapshotNames(){return caches.keys().then(keys=>keys.filter(k=>k.startsWith(prefix)))}
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    // CacheStorage keys are ordered by creation. Keep one complete predecessor
    // for old hashed assets. Never remove newer snapshots a worker may be filling.
    const names=await snapshotNames()
    const current=names.indexOf(cacheName)
    if(current>=0){
      let retained=false
      for(const key of names.slice(0,current).reverse()){
        if(!retained&&await caches.match(entry,{cacheName:key})){retained=true;continue}
        await caches.delete(key)
      }
    }
    await self.clients.claim()
  })())
})
self.addEventListener('message',event=>{
  if(event.data!=='apply-update'||!event.source)return
  event.waitUntil((async()=>{
    const clients=await self.clients.matchAll({includeUncontrolled:true,type:'window'})
    if(clients.some(c=>c.id!==event.source.id&&c.url.startsWith(scope))){
      event.source.postMessage('close-others')
      return
    }
    await self.skipWaiting()
  })())
})

async function navigate(request){
  const controller=new AbortController()
  const deadline=setTimeout(()=>controller.abort(),navigationTimeout)
  let online
  try{
    online=await fetch(request,{cache:'no-store',signal:controller.signal})
    // Missing/forbidden routes are not offline pages. Keep real responses.
    if(online.status<500){
      // The landing HTML is small. Include its body in the deadline, not
      // just its headers, and preserve the original network response.
      if(online.ok&&online.headers.get('content-type')?.includes('text/html'))
        await online.clone().arrayBuffer()
      return online
    }
  }catch{
    // Don't return a partial response whose stream already aborted.
    online=undefined
  }
  finally{clearTimeout(deadline)}
  // Never overwrite this version's offline HTML with another version's
  // network response. It must always match the assets verified on install.
  return await caches.match(entry,{cacheName})||online||Response.error()
}

async function asset(request,href,hashed){
  const own=await caches.match(href,{cacheName})
  if(own)return own
  if(hashed){
    // The newer online document can run before its worker activates; or a
    // client may still hold a previous document. Identical hash URLs match.
    for(const key of (await snapshotNames()).reverse()){
      if(key===cacheName)continue
      const cached=await caches.match(href,{cacheName:key})
      if(cached)return cached
    }
  }
  return fetch(request)
}

self.addEventListener('fetch',event=>{
  const req=event.request
  if(req.method!=='GET'||!req.url.startsWith(scope)||req.headers.has('range'))return
  const url=new URL(req.url)
  url.search='';url.hash=''
  const landing=url.href===scope||url.href===entry
  if(req.mode==='navigate'){
    if(landing)event.respondWith(navigate(req))
    return
  }
  // This is the static Vite fingerprint shape, not a catch-all asset cache.
  const hashed=/^assets\/[\w.-]+-[\w-]{8}\.(?:js|css|webp)$/.test(url.href.slice(scope.length))
  if((shell.has(url.href)&&!landing)||hashed)event.respondWith(asset(req,url.href,hashed))
})
