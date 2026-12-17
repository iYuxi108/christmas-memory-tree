import {captureDate,validDate} from './MemoryDate.js'
const STORES=['photos','originals','thumbnails','settings']

function upgrade(req,oldVersion){
  const db=req.result
  if(oldVersion===0){
    db.createObjectStore('photos',{keyPath:'id',autoIncrement:true})
    db.createObjectStore('originals')
    db.createObjectStore('settings')
  }
  const photos=req.transaction.objectStore('photos')
  photos.createIndex('assetId','assetId')
  const thumbnails=db.createObjectStore('thumbnails',{autoIncrement:true})
  thumbnails.createIndex('size','size')
  if(oldVersion!==1) return

  // Keep v1 original keys, photo IDs and ordering. The version change is atomic.
  const files=req.transaction.objectStore('originals')
  const cursor=photos.openCursor()
  cursor.onsuccess=()=>{
    const entry=cursor.result
    if(!entry) return
    const {id,name,thumb}=entry.value
    const original=files.get(id)
    original.onsuccess=()=>{
      const file=original.result
      if(!file || !thumb){ req.transaction.abort(); return }
      thumbnails.add({size:file.size,thumb},id)
      entry.update({id,name,assetId:id,size:file.size,type:file.type,uploadedAt:null})
      entry.continue()
    }
  }
}

// Compare bytes only for same-size candidates. Works on LAN HTTP as well as localhost.
async function identical(a,b){
  const chunk=256*1024
  for(let i=0;i<a.size;i+=chunk){
    const [left,right]=await Promise.all([a,b].map(async file=>
      new Uint8Array(await file.slice(i,i+chunk).arrayBuffer())))
    for(let j=0;j<left.length;j++) if(left[j]!==right[j]) return false
  }
  return true
}

export class PhotoStorage {
  async open() {
    if(!window.indexedDB) throw new Error('当前浏览器不支持 IndexedDB')
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open('ChristmasTreeLocal',2)
      let blocked=false
      req.onupgradeneeded=e=>upgrade(req,e.oldVersion)
      req.onerror=()=>reject(req.error)
      req.onblocked=()=>{
        blocked=true
        reject(new Error('请关闭其他圣诞树页面并刷新'))
      }
      req.onsuccess=()=>{
        if(blocked){req.result.close();return}
        this.db=req.result
        this.db.onversionchange=()=>this.close()
        resolve()
      }
    })
  }

  // Return the result only once every request in this transaction has committed.
  run(mode,op) {
    return new Promise((resolve,reject)=>{
      const tx=this.db.transaction(STORES,mode)
      let result
      tx.oncomplete=()=>resolve(result)
      tx.onabort=()=>reject(tx.error || new Error('本地存储事务失败'))
      try{
        op(Object.fromEntries(STORES.map(key=>[key,tx.objectStore(key)])),value=>{result=value})
      }catch(error){
        tx.abort()
        reject(error)
      }
    })
  }
  ids(){
    return this.run('readonly',({photos},done)=>{
      const keys=photos.getAllKeys()
      keys.onsuccess=()=>done(keys.result.reverse())
    })
  }
  list(){
    return this.run('readonly',({photos,thumbnails},done)=>{
      const rows=photos.getAll(), thumbs=new Map()
      rows.onsuccess=()=>{
        for(const row of rows.result){
          if(thumbs.has(row.assetId)) continue
          const request=thumbnails.get(row.assetId)
          thumbs.set(row.assetId,request)
        }
        done({rows:rows.result,thumbs})
      }
    }).then(({rows,thumbs})=>rows.map(row=>({...row,thumb:thumbs.get(row.assetId).result.thumb})))
  }
  original(id){
    return this.run('readonly',({photos,originals},done)=>{
      const photo=photos.get(id)
      photo.onsuccess=()=>{
        if(!photo.result) return
        const file=originals.get(photo.result.assetId)
        file.onsuccess=()=>done(file.result)
      }
    })
  }
  get(key){
    return this.run('readonly',({settings},done)=>{
      const read=settings.get(key)
      read.onsuccess=()=>done(read.result)
    })
  }
  saveWish(text,ink){
    return this.run('readwrite',({settings})=>{
      if(text)settings.put(text,'wish')
      else settings.delete('wish')
      if(ink)settings.put(ink,'handwriting')
      else settings.delete('handwriting')
    })
  }
  set(key,value){
    return this.run('readwrite',({settings})=>{
      if(value===undefined) settings.delete(key)
      else settings.put(value,key)
    })
  }
  useExamples(){
    return this.run('readonly',({settings},done)=>{
      const req=settings.get('examples')
      req.onsuccess=()=>done(req.result)
    })
  }
  examples(show){return this.run('readwrite',({settings})=>settings.put(show,'examples'))}

  music(){
    return this.run('readonly',({settings},done)=>{
      const request=settings.get('music')
      request.onsuccess=()=>done(request.result)
    })
  }
  saveMusic(file){
    return this.run('readwrite',({settings})=>{
      if(file) settings.put(file,'music')
      else settings.delete('music')
    })
  }

  updateDate(id,taken,legacyOnly=false){
    if(taken!==null&&!validDate(taken))throw new Error('无效日期')
    return this.run('readwrite',({photos},done)=>{
      const r=photos.get(id)
      r.onsuccess=()=>{
        if(!r.result)return
        if(!legacyOnly||r.result.taken===undefined){
          r.result.taken=taken
          photos.put(r.result)
        }
        done(r.result.taken)
      }
    })
  }
  async add(image,makeThumbnail,signal){
    const taken=await captureDate(image)
    signal?.throwIfAborted()
    const candidates=await this.run('readonly',({thumbnails},done)=>{
      const keys=thumbnails.index('size').getAllKeys(image.size)
      keys.onsuccess=()=>done(keys.result)
    })
    for(const key of candidates){
      const existing=await this.run('readonly',({originals},done)=>{
        const file=originals.get(key)
        file.onsuccess=()=>done(file.result)
      })
      if(!existing || !await identical(image,existing)) continue
      signal?.throwIfAborted()
      const row=await this.insert(image,key,null,taken)
      if(row) return row
    }
    const thumb=await makeThumbnail(image)
    signal?.throwIfAborted()
    return this.insert(image,null,thumb,taken)
  }
  insert(image,existingId,thumb,taken){
    return this.run('readwrite',({photos,originals,thumbnails,settings},done)=>{
      function attach(assetId,thumb){
        const row={assetId,taken,name:image.name,size:image.size,type:image.type,uploadedAt:Date.now()}
        const id=photos.add(row)
        id.onsuccess=()=>done({...row,id:id.result,thumb})
        settings.put(false,'examples')
      }
      if(existingId!==null){
        // A different tab could have removed the final copy during comparison.
        const found=thumbnails.get(existingId)
        found.onsuccess=()=>{if(found.result) attach(existingId,found.result.thumb)}
      }else{
        const key=thumbnails.add({size:image.size,thumb})
        key.onsuccess=()=>{
          originals.add(image,key.result)
          attach(key.result,thumb)
        }
      }
    })
  }
  remove(id) {
    return this.run('readwrite',({photos,originals,thumbnails,settings})=>{
      const main=settings.get('featured')
      main.onsuccess=()=>{if(main.result===id)settings.delete('featured')}
      const photo=photos.get(id)
      photo.onsuccess=()=>{
        if(!photo.result) return
        const key=photo.result.assetId
        photos.delete(id)
        const remaining=photos.index('assetId').count(key)
        remaining.onsuccess=()=>{
          if(remaining.result) return
          originals.delete(key)
          thumbnails.delete(key)
        }
      }
    })
  }
  clear() {
    return this.run('readwrite',({photos,originals,thumbnails,settings})=>{
      settings.delete('featured')
      photos.clear()
      originals.clear()
      thumbnails.clear()
      settings.put(false,'examples')
    })
  }
  close() { this.db?.close() }
}
