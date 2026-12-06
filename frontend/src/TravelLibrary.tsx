import {PixelButton} from './PixelControls'
import {useEffect,useState,type ReactNode} from 'react'
import type {Archive,Link,Note,Plan} from './workspaceApi'
import type {Change} from './useWorkspace'
import type {Block} from './block'
import {isTravelBlock} from './blockDetails'
import {seoulDateTime} from './blockApi'
import {blogRequest} from './blogApi'
import {BlogPhoto} from './BlogPhoto'
import {LogbookDetail} from './LogbookDetail'
import {PlaceLabel} from './PlaceLabel'
import {placeKey} from './recordSuggestions'
import {TravelRoute} from './TravelRoute'

function TravelDates({travel}:{travel?:Archive}){
  const [start,setStart]=useState(travel?.departure_date??'')
  const [end,setEnd]=useState(travel?.end_date??'')
  return <>
    <label>출발일<input name="departure_date" type="date" defaultValue={travel?.departure_date??''} required={!!end}
      onChange={e=>setStart(e.target.value)}/></label>
    <label>종료일<input name="end_date" type="date" defaultValue={travel?.end_date??''} min={start||undefined} required={!!start}
      onChange={e=>setEnd(e.target.value)}/></label>
  </>
}

type Photo={trip_id:string; block_id:string; photo:string}
type Props={trips:Archive[];trip?:Archive;select:(id:string)=>void;blocks:Block[];links:Link[];notes:Note[];
  plans:Plan[];candidates:Block[];token:string;change:Change;busy:boolean;linkForm:ReactNode;
  onOpenBlock:(block:Block,element:HTMLElement)=>void;onDeleted:()=>void}

function period(trip:Archive){
  return trip.departure_date && trip.end_date?trip.departure_date+' – '+trip.end_date:'기간 미정'
}

export function TravelLibrary({trips,trip,select,blocks,links,notes,plans,candidates,token,change,busy,linkForm,onOpenBlock,onDeleted}:Props){
  const [editing,setEditing]=useState(false)
  const [photos,setPhotos]=useState<Photo[]>([])
  const [photoError,setPhotoError]=useState(false)
  const [retry,setRetry]=useState(0)
  const linkKey=links.map(l=>l.id).join(',')
  useEffect(()=>{
    const c=new AbortController()
    async function read(){
      const all:Photo[]=[]
      for(let offset=0;;offset+=100){
        const response=await blogRequest(token,'travel-photos?offset='+offset,{signal:c.signal})
        const rows:Photo[]=await response.json()
        all.push(...rows)
        if(rows.length<100)break
      }
      if(!c.signal.aborted){setPhotos(all);setPhotoError(false)}
    }
    void read().catch(()=>{if(!c.signal.aborted)setPhotoError(true)})
    return ()=>c.abort()
  },[linkKey,token,retry])
  const photoStatus=photoError&&<p role="alert">여행 사진을 불러오지 못했어요. <button onClick={()=>setRetry(n=>n+1)}>다시 시도</button></p>
  const form=editing&&<form className="compact-editor" onSubmit={async e=>{
    e.preventDefault()
    const data=new FormData(e.currentTarget)
    const fields={title:data.get('title'),departure_date:data.get('departure_date')||null,end_date:data.get('end_date')||null}
    if(await change('archives',trip?'PATCH':'POST',trip?fields:{...fields,kind:'travel'},trip?.id))setEditing(false)
  }}><label>여행 이름<input name="title" defaultValue={trip?.title} required maxLength={160}/></label>
    <TravelDates travel={trip}/><PixelButton type="submit" variant="primary" disabled={busy}>여행 저장</PixelButton><button type="button" disabled={busy} onClick={()=>setEditing(false)}>취소</button></form>
  if(!trip){
    const today=seoulDateTime(new Date()).date
    const status=(t:Archive)=>!t.departure_date||!t.end_date?'기간 미정':today<t.departure_date?'예정':today>t.end_date?'지난 여행':'진행 중'
    return <><PixelButton variant="primary" icon="add" aria-expanded={editing} onClick={()=>setEditing(!editing)}>여행 추가</PixelButton>{form}{photoStatus}
      {!trips.length&&<p>등록한 여행이 여기에 표시됩니다.</p>}
      {['진행 중','예정','지난 여행','기간 미정'].map(label=>{
        const rows=trips.filter(t=>status(t)===label).sort((a,b)=>(label==='지난 여행'?-1:1)*(a.departure_date??'').localeCompare(b.departure_date??'')||a.title.localeCompare(b.title))
        return rows.length>0&&<section className="phase-logbook-group" key={label}><h3>{label}</h3><ul className="phase-logbooks travel-cards">{rows.map(t=>{
          const cover=photos.find(p=>p.trip_id===t.id)
          return <li className="phase-logbook-card" key={t.id}>{cover&&<BlogPhoto key={cover.photo} token={token} photo={cover.photo}/>}
            <PixelButton icon="move" onClick={()=>select(t.id)}>{t.title}</PixelButton><p><small>{period(t)}</small></p></li>
        })}</ul></section>
      })}</>
  }
  const places=new Map<string,Block>()
  for(const b of blocks){
    const key=placeKey(b.placeId,b.place)
    if(key&&!b.duringRoute&&!isTravelBlock(b)&&!places.has(key))places.set(key,b)
  }
  const people=[...new Set(blocks.flatMap(b=>b.people??[]))]
  const paid=blocks.filter(b=>b.amountKrw!=null)
  const routes=blocks.filter(isTravelBlock)
  return <LogbookDetail book={trip} blocks={blocks} links={links} notes={notes} change={change} busy={busy} onOpenBlock={onOpenBlock}
    blockExtras={b=><>{isTravelBlock(b)?<p><TravelRoute block={b}/></p>:b.placeId&&<p className="phase-record-meta"><PlaceLabel id={b.placeId} alias={b.place}/></p>}
      {!!b.people?.length&&<p className="phase-record-meta">함께한 사람 · {b.people.join(', ')}</p>}{!!b.menus?.length&&<p className="phase-record-meta">메뉴 · {b.menus.join(', ')}</p>}
      {b.amountKrw!=null&&<p className="phase-record-meta">지출 · {BigInt(b.amountKrw).toLocaleString()}원</p>}
      {photos.filter(p=>p.trip_id===trip.id&&p.block_id===b.id).map((p,i)=><BlogPhoto key={p.photo+i} token={token} photo={p.photo}/>)}</>}
    management={<><p>{period(trip)}</p><button aria-expanded={editing} onClick={()=>setEditing(!editing)}>여행 정보 수정</button>{form}
      <h4>방문 장소 · {places.size}곳</h4>{places.size?[...places].map(([key,b])=><div key={key}><PlaceLabel id={b.placeId} alias={b.place}/></div>):<p>기록된 장소가 없어요.</p>}
      <h4>함께한 사람</h4><p>{people.join(', ')||'기록된 사람이 없어요.'}</p>
      <h4>기록된 지출</h4><p>{paid.length?paid.reduce((n,b)=>n+BigInt(b.amountKrw!),0n).toLocaleString()+'원':'입력된 금액이 없어요.'}</p>
      <h4>이동 경로</h4>{routes.length?<ol>{routes.map(b=><li key={b.id}>{b.startDate} {b.startTime} · <TravelRoute block={b}/></li>)}</ol>:<p>연결한 이동 기록이 없어요.</p>}
      <h4>여행 계획</h4>{plans.length?<ul>{plans.map(p=><li key={p.id}>{p.day} {p.start_time?.slice(0,5)} · {p.title}</li>)}</ul>:<p>연결한 예정 일정이 없어요.</p>}
      {photoStatus}
      <details><summary>여행 관리</summary>{linkForm}
        {!!candidates.length&&<details><summary>여행 기간의 활동 후보</summary>{candidates.map(b=><button key={b.id} disabled={busy}
          onClick={()=>change('links','POST',{archive_id:trip.id,block_id:b.id})}>{b.startDate} · {b.activityName||b.place} 연결</button>)}</details>}
        <button disabled={busy} onClick={async()=>{
          if(window.confirm('여행과 여행 노트를 삭제할까요? 연결된 원본 Block과 사진은 보존됩니다.')&&await change('archives','DELETE',undefined,trip.id))onDeleted()
        }}>여행 삭제</button></details></>}
  />
}
