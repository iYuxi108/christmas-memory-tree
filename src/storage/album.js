import { PhotoStorage } from './PhotoStorage.js'

// These imports resolve to hashed URLs, without fetching the images.
const urls=import.meta.glob('../images/examples/0[1-9].webp',{eager:true,import:'default'})
export const examples=[3,0,2,4,1,6,7,5,8].map(id=>({
  id,name:'示例照片',demo:true,url:urls['../images/examples/0'+(id+1)+'.webp']
}))

export const storage=new PhotoStorage()
export const opened=storage.open()
export const album=opened.then(()=>Promise.all([storage.list(),storage.useExamples()]))
