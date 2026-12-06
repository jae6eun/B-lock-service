import {useContext,useEffect,useId,useRef,useState} from 'react'
import {PlacesAuth,placesRequest,type Suggestion} from './placesApi'
import {GoogleCredit,PlaceLabel} from './PlaceLabel'
import {PlaceMapPreview} from './PlaceMapPreview'
import {placeKey,normalize} from './recordSuggestions'
import type {Block} from './block'

const groupLabels = ['최근 방문','기존 기록','외부 검색']
const choiceGroup = (choice: Choice) => choice.visit ? choice.id ? 0 : 1 : 2

type Choice = {id?:string; name:string; prediction?:Suggestion; visit?:Block}
export function PlaceEntry({label="장소",value,placeId,change,history,pixel=false,mapPreview=true}:{label?:string;pixel?:boolean;mapPreview?:boolean;value:string;placeId?:string|null;
  change:(value:string,id:string|null,sessionToken?:string)=>void;history:Block[]}) {
  const token=useContext(PlacesAuth)
  const input=useRef<HTMLInputElement>(null)
  const session=useRef<string|undefined>(undefined)
  const [selectedSession,setSelectedSession]=useState<string>()
  const [preview,setPreview]=useState(false)
  const [open,setOpen]=useState(false)
  const [activeKey,setActiveKey]=useState('')
  const [reply,setReply]=useState<{query:string;items:Suggestion[];error?:string}>()
  const query=value.trim()
  const id=useId()
  useEffect(()=>{
    if (!open || placeId || !query || query.length>200) return
    session.current ??= crypto.randomUUID()
    const sessionToken=session.current
    const controller=new AbortController()
    const timer=setTimeout(async()=>{
      try {
        const {items}=await placesRequest<{items:Suggestion[]}>(token,'autocomplete',{input:query,sessionToken},controller.signal)
        if(!controller.signal.aborted)setReply({query,items})
      }catch(error){if(!controller.signal.aborted)setReply({query,items:[],error:(error as Error).message})}
    },300)
    return ()=>{clearTimeout(timer);controller.abort()}
  },[open,query,placeId,token])
  const choices:Choice[]=[]
  const seen=new Set<string>()
  const current=reply?.query===query ? reply : undefined
  const predictions=new Map(current?.items.map(item=>[item.id,item]))
  for (const visit of history){
    const key=placeKey(visit.placeId,visit.place)
    const prediction=visit.placeId ? predictions.get(visit.placeId) : undefined
    if(!key || seen.has(key) || (!prediction && !normalize(visit.place).includes(normalize(query))))continue
    seen.add(key)
    choices.push({id:visit.placeId??undefined,name:visit.place,visit,prediction})
    if(choices.length===8)break
  }
  for(const item of current?.items??[]){
    const key=placeKey(item.id,'')
    if(seen.has(key))continue
    seen.add(key)
    const visit=history.find(b=>b.placeId===item.id)
    choices.push({id:item.id,name:visit?.place??'',visit,prediction:item})
  }
  choices.sort((a,b)=>pixel ? choiceGroup(a)-choiceGroup(b) : Number(!!b.visit)-Number(!!a.visit))
  const active=choices.findIndex(c=>placeKey(c.id,c.name)===activeKey)
  function pick(choice:Choice){
    setPreview(!!choice.id)
    setSelectedSession(choice.prediction?session.current:undefined)
    change(choice.name || (!mapPreview ? choice.prediction?.name ?? '' : ''),choice.id??null,choice.prediction ? session.current : undefined)
    setOpen(false);setActiveKey('');session.current=undefined
    input.current?.closest('.entry-row')?.nextElementSibling?.querySelector('input')?.focus()
  }
  return <div className="entry-row"><label htmlFor={id}>{label}</label><div>
    <input ref={input} id={id} autoComplete="off" value={value} placeholder={placeId && mapPreview?'별칭 (선택)':'장소 검색 또는 직접 입력'}
      role="combobox" aria-autocomplete="list" aria-expanded={open&&!placeId} aria-controls={id+'-list'} aria-activedescendant={open&&choices[active]?id+'-'+active:undefined}
      onFocus={()=>setOpen(!placeId)} onBlur={()=>{setOpen(false);session.current=undefined;setReply(undefined)}}
      onChange={e=>{change(e.target.value,mapPreview ? placeId??null : null);setActiveKey('');setOpen(!mapPreview || !placeId)}}
      onKeyDown={e=>{
        if(placeId||e.nativeEvent.isComposing||e.nativeEvent.keyCode===229)return
        if(e.key==='Escape'&&open){e.stopPropagation();setOpen(false);return}
        if(choices.length && (e.key==='ArrowDown'||e.key==='ArrowUp')){
          e.preventDefault();setOpen(true);const next=choices[(active+(e.key==='ArrowDown'?1:active<0?0:-1)+choices.length)%choices.length]
          setActiveKey(placeKey(next.id,next.name))
        }else if(e.key==='Enter'&&!e.metaKey&&!e.ctrlKey&&open&&choices[active]){
          e.preventDefault();e.stopPropagation();pick(choices[active])
        }
      }}/>
    {mapPreview && placeId && <div><PlaceLabel id={placeId} sessionToken={selectedSession} preview={preview}/> <button type="button" onClick={()=>{change(value,null);setSelectedSession(undefined);input.current?.focus();setOpen(true)}}>연결 해제</button></div>}
    {mapPreview && placeId && !preview && <button type="button" onClick={()=>setPreview(true)}>지도 미리보기</button>}
    {mapPreview && <PlaceMapPreview id={preview ? placeId : null} sessionToken={selectedSession}/>}
    {open&&!placeId && (choices.length>0 || current) && <div id={id+'-list'} role="listbox" className="entry-options">{(pixel ? groupLabels : ['']).map((heading, group)=>{
      const entries=choices.map((c,i)=>({c,i})).filter(({c})=>!pixel || choiceGroup(c)===group)
      return entries.length > 0 && <div key={heading} role={pixel ? 'group' : undefined} aria-label={heading || undefined}>
      {pixel && <small className="entry-option-kind" aria-hidden="true">{heading}</small>}
      {entries.map(({c,i})=>
      <button type="button" key={placeKey(c.id,c.name)} id={id+'-'+i} role="option" aria-selected={active===i} tabIndex={-1}
        onMouseDown={e=>e.preventDefault()} onClick={()=>pick(c)}>
        {pixel ? <><strong>{c.prediction ? c.name || c.prediction.name : c.name || c.visit?.activityName || '장소 기록'}</strong>
        {c.prediction ? <span className="entry-option-detail">
          {c.name && c.name !== c.prediction.name && c.prediction.name+' · '}{c.prediction.address} <GoogleCredit/>
        </span> : c.visit?.startDate && <span className="entry-option-detail">{c.visit.startDate}</span>}</> : <>
          {c.visit?'최근 방문 · ':'외부 검색 · '}
          {c.prediction?<>{c.name && c.name+' · '}{c.prediction.name} · {c.prediction.address} <GoogleCredit/></>
            :c.name || <>{c.visit?.startDate} {c.visit?.activityName || '장소 기록'}</>}
        </>}
      </button>)}
      </div>
    })}
      {current && !current.items.length && <small role="status">{current.error??'검색 결과가 없어요. 입력한 장소명을 사용할 수 있어요.'}</small>}
    </div>}
    <small><a href="/places-policy.html" target="_blank" rel="noreferrer">장소 검색 이용 및 개인정보 안내</a></small>
  </div></div>
}
