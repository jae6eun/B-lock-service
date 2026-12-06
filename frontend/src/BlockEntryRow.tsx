import { useId, useState } from 'react'

export function BlockEntryRow({label,value,change,options=[],multiple=false,numeric=false}:{
  label:string; value:string; change:(value:string)=>void; options?:string[]; multiple?:boolean; numeric?:boolean
}) {
  const id=useId()
  const [open,setOpen]=useState(false)
  const [active,setActive]=useState(-1)
  const split=multiple ? value.lastIndexOf(',')+1 : 0
  const prefix=value.slice(split).trim().toLocaleLowerCase()
  const matches=[...new Set(options)].filter(v=>v.toLocaleLowerCase().includes(prefix)).slice(0,8)
  function pick(v:string){
    change((split ? value.slice(0,split)+' ' : '')+v)
    setOpen(false)
    setActive(-1)
  }
  return <div className="entry-row"><label htmlFor={id}>{label}</label>
    <input id={id} value={value} inputMode={numeric?'numeric':'text'} autoComplete="off"
      role={options.length?'combobox':undefined} aria-expanded={options.length?open:undefined}
      aria-controls={options.length?id+'-list':undefined} aria-activedescendant={open && active>=0?id+active:undefined}
      onFocus={()=>{setOpen(true);setActive(-1)}} onBlur={()=>setOpen(false)} onChange={e=>{change(e.target.value);setOpen(true);setActive(-1)}}
      onKeyDown={e=>{
        if(e.nativeEvent.isComposing || e.nativeEvent.keyCode===229)return
        if(matches.length && ['ArrowDown','ArrowUp'].includes(e.key)){
          e.preventDefault();setOpen(true);setActive(active<0 ? (e.key==='ArrowDown'?0:matches.length-1) : (active+(e.key==='ArrowDown'?1:-1)+matches.length)%matches.length)
        }else if(e.key==='Enter' && !e.ctrlKey && !e.metaKey && open && matches[active]){
          e.preventDefault();e.stopPropagation();pick(matches[active])
        }
        else if(e.key==='Escape' && open){e.stopPropagation();setOpen(false)}
      }}/>
    {open && matches.length>0 && <div className="entry-options" id={id+'-list'} role="listbox">{matches.map((v,i)=>
      <button key={v} type="button" role="option" id={id+i} tabIndex={-1} aria-selected={active===i}
        onMouseDown={e=>e.preventDefault()} onClick={()=>pick(v)}>{numeric?'이전 결제 · '+BigInt(v).toLocaleString('ko-KR')+'원':v}</button>)}</div>}
  </div>
}
