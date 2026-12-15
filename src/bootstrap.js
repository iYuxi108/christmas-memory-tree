import './style.css'
import { album,examples } from './storage/album.js'

// Race the first three prints against the 3D bundle, only for demo albums.
// Handle a storage failure here too, since the UI may not be loaded yet.
album.then(([rows,show])=>{
  if(rows.length || show===false) return
  for(const {url} of examples.slice(0,3)){
    const link=document.createElement('link')
    link.rel='preload'
    link.as='image'
    link.fetchPriority='high'
    link.href=url
    document.head.append(link)
  }
},()=>{
  // PhotoUploader presents the IndexedDB error once the UI is ready.
})

import('./main.js').catch(error=>{
  document.querySelector('.greeting').style.visibility=''
  console.error('网页加载失败',error)
  const problem=document.getElementById('problem')
  problem.textContent='网页加载失败，请检查网络连接后刷新。'
  problem.hidden=false
})
