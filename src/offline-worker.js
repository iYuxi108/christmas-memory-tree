const revision='__REVISION__'
const scope=self.registration.scope
const prefix='tree:'+scope+':'
const cacheName=prefix+revision
const shell=new Set(__SHELL__.map(path=>new URL(path,scope).href))
self.addEventListener('install',event=>{
  // addAll is atomic. An interrupted cache fill leaves the previous worker active.
  event.waitUntil(caches.open(cacheName).then(cache=>
    cache.addAll([...shell].map(url=>new Request(url,{cache:'reload'})))))
})
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==cacheName)await caches.delete(key)
    await self.clients.claim()
  })())
})
self.addEventListener('message',event=>{
  if(event.data!=='apply-update')return
  event.waitUntil((async()=>{
    const clients=await self.clients.matchAll({includeUncontrolled:true,type:'window'})
    if(clients.some(c=>c.id!==event.source.id && c.url.startsWith(scope))){
      event.source.postMessage('close-others')
      return
    }
    await self.skipWaiting()
  })())
})
self.addEventListener('fetch',event=>{
  const req=event.request
  if(req.method!=='GET'||!req.url.startsWith(scope)||req.headers.has('range'))return
  const url=new URL(req.url)
  url.search='';url.hash=''
  const resource=url.href===scope?new URL('index.html',scope).href:url.href
  if(!shell.has(resource))return
  event.respondWith(caches.open(cacheName).then(async cache=>(await cache.match(resource))||fetch(req)))
})
