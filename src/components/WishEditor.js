import {inkPad} from './InkPad.js'
import {validInk} from '../scene/Handwriting.js'
import {$} from '../utils/helpers.js'
import {toast} from './ControlPanel.js'

const segmenter=typeof Intl.Segmenter==='function'&&new Intl.Segmenter('zh-CN',{granularity:'grapheme'})
export function letters(value,count=24){
  const clean=String(value||'').replace(/[\r\n\t]+/g,' ')
  const list=[]
  if(segmenter){
    for(const {segment} of segmenter.segment(clean)){
      if(list.length===count)break
      list.push(segment)
    }
  }else{
    for(const unit of clean){
      if(list.length&&(/^[\p{Mark}\p{Emoji_Modifier}\u200d]$/u.test(unit)||list.at(-1).endsWith('\u200d')))list[list.length-1]+=unit
      else if(list.length<count)list.push(unit)
      else break
    }
  }
  return list
}
export function wishEditor(scene,storage,opened){
  const input=$('#wishText'),dialog=$('#wishEditor'),save=$('#wishSave')
  let value='',saved
  const pad=inkPad(),mode=$('#wishMode')
  const chosen=()=>saved?.active?saved:value
  mode.onchange=()=>{
    $('#typedWish').hidden=mode.value==='ink'
    $('#inkWish').hidden=mode.value!=='ink'
    if(mode.value==='text')pad.stop()
  }
  dialog.addEventListener('close',()=>pad.stop())
  function set(text,ink){
    saved=validInk(ink?.lines)?ink:null
    value=letters(text).join('').trim()
    if(scene)scene.wish.message=chosen()
  }
  const loading=opened.then(()=>Promise.all([storage.get('wish'),storage.get('handwriting')])).then(args=>set(...args)).catch(()=>{})
  function preview(){
    const parts=letters(input.value)
    input.value=parts.join('')
    $('#wishCount').textContent=parts.length+' / 24'
    $('#wishPreview').textContent=input.value.trim()||'空白时只显示星顶图案'
  }
  $('#wishes').onclick=async()=>{
    await loading
    mode.value=saved?.active?'ink':'text'
    mode.onchange()
    pad.reset(saved?.lines)
    input.value=value
    preview()
    dialog.showModal()
  }
  input.oninput=e=>{if(!e.isComposing)preview()}
  input.oncompositionend=preview
  $('#wishClear').onclick=()=>{input.value='';preview();input.focus()}
  save.onclick=async()=>{
    const active=mode.value==='ink'
    const ink=validInk(pad.lines)?{active,lines:pad.lines.map(line=>line.slice())}:null
    if(active&&!ink){$('#inkHint').textContent='请先写几笔，或切换到键入文字。';return}
    save.disabled=true
    const text=letters(input.value).join('').trim()
    try{
      await storage.saveWish(text,ink)
      set(text,ink)
      toast(active||text?'已保存，轻点树顶星星查看':'已清空星顶祝福')
      dialog.close()
    }catch{toast('本机保存失败，请检查浏览器存储空间。')}
    finally{save.disabled=false}
  }
  return {loading,get text(){return value},get art(){return chosen()}}
}
