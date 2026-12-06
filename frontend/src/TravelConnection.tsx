import type {Archive} from './workspaceApi'

export function TravelConnection({archives,ids,start,end,auto,change}:{
  archives:Archive[];ids:string[];start:string;end:string;auto:boolean;change:(id:string,checked:boolean)=>void
}){
  const trips=archives.filter(a=>a.kind==='travel')
  const linked=trips.filter(a=>ids.includes(a.id))
  const candidates=trips.filter(a=>a.departure_date && a.end_date && start && end>=start &&
    a.departure_date<=end && a.end_date>=start && !ids.includes(a.id))
  const only=candidates.length===1?candidates[0]:undefined
  const suggested=auto && !linked.length && only?.departure_date && only.end_date && only.departure_date<=start && only.end_date>=end?only:undefined
  if(!linked.length && !candidates.length)return null
  return <div aria-label="기간별 여행 연결">
    {linked.map(a=><span key={a.id}>여행 · {a.title} <button type="button" onClick={()=>change(a.id,false)}>연결 해제</button> </span>)}
    {suggested?<span>여행 · {suggested.title} (자동 연결) <button type="button" onClick={()=>change(suggested.id,false)}>연결 해제</button></span>:
      candidates.map(a=><button key={a.id} type="button" onClick={()=>change(a.id,true)}>여행 후보 · {a.title} 연결</button>)}
  </div>
}
