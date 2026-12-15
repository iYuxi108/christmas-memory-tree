import * as T from 'three'

export const TAU = Math.PI * 2
export const clamp = (x, min, max) => Math.min(max, Math.max(min, x))
export const $ = selector => document.querySelector(selector)

export function random(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

export function geometry(attributes) {
  const geo = new T.BufferGeometry()
  for (const [key, [array, stride]] of Object.entries(attributes))
    geo.setAttribute(key, new T.Float32BufferAttribute(array, stride))
  return geo
}

export function disposeTree(root) {
  const resources = new Set()
  root.traverse(obj => {
    if (obj.geometry) resources.add(obj.geometry)
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
    for (const mat of mats) {
      if (!mat) continue
      resources.add(mat)
      if (mat.map) resources.add(mat.map)
      for (const u of Object.values(mat.uniforms ?? {}))
        if (u.value?.isTexture) resources.add(u.value)
    }
    if (obj.isInstancedMesh) resources.add(obj)
  })
  resources.forEach(resource => resource.dispose())
  root.clear()
}

export function loadImage(url,priority='auto') {
  const img = new Image()
  img.fetchPriority=priority
  img.decoding = 'async'
  return new Promise((resolve, reject) => {
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('图片无法读取，请检查文件是否损坏'))
    img.src = url
  })
}

export async function readImage(blob) {
  const url = URL.createObjectURL(blob)
  try { return await loadImage(url) }
  finally { URL.revokeObjectURL(url) }
}

export function squareCrop(ctx, image, x, y, size) {
  const s = Math.min(image.width, image.height)
  ctx.drawImage(image, (image.width - s) / 2, (image.height - s) / 2, s, s, x, y, size, size)
}
