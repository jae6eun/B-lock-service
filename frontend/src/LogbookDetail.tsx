import {PixelButton} from './PixelControls'
import {PixelIcon} from './PixelIcon'
import {isReading} from './readingStats'
import {dailyActivity} from './logbookActivity'
import {LogbookActivityCalendar} from './LogbookActivityCalendar'
import {DuringRoute} from './TravelRoute'
import {visibleDetails} from './blockDetails'
import {Fragment, useState} from 'react'
import type {ReactNode} from 'react'
import type {Block} from './block'
import {seoulDateTime} from './blockApi'
import {duration} from './focusTime'
import {categories} from './categories'
import {periodBounds,summarizeTime} from './timeSummary'
import type {Change} from './useWorkspace'
import type {Archive,Link,Note} from './workspaceApi'
import './LogbookDetail.css'

type Entry = {day:string; time:string; group:string; side:number; order:number; id:string} &
  ({kind:'block';block:Block;link:Link}|{kind:'note';note:Note})
type Draft = {note?:Note;link?:Link;side?:'before'|'after'}
function entries(blocks:Block[],links:Link[],notes:Note[], newest:boolean) {
  const result:Entry[]=[]
  const byBlock=new Map(links.map(link=>[link.block_id,link]))
  const byLink=new Map<string,Block>()
  for(const block of blocks){
    const link=byBlock.get(block.id)
    if(!link)continue
    byLink.set(link.id,block)
    result.push({kind:'block',block,link,day:block.startDate,time:block.startTime,group:block.id,side:0,order:0,id:block.id})
  }
  for(const note of notes){
    const anchor=byLink.get(note.anchor_link_id??'')
    const saved=note.display_at?seoulDateTime(note.display_at):undefined
    result.push({kind:'note',note,day:anchor?.startDate??saved?.date??note.record_date??'',
      time:anchor?.startTime??saved?.time??'',group:anchor?.id??note.placement_block_id??note.id,
      side:note.placement==='before'?-1:1,order:note.placement_order??0,id:note.id})
  }
  return result.sort((a,b)=>Number(!a.day)-Number(!b.day) ||
    (newest?-1:1)*(a.day.localeCompare(b.day)||a.time.localeCompare(b.time)||a.group.localeCompare(b.group)) ||
    a.side-b.side || a.order-b.order || a.id.localeCompare(b.id))
}
function minutes(value:number){return value>=60?Math.floor(value/60)+'시간 '+(value%60?value%60+'분':''):value+'분'}

function totals(blocks:Block[]){
  const dates=blocks.flatMap(b=>[b.startDate,b.endDate]).sort()
  return dates.length?summarizeTime(blocks,dates[0],periodBounds(dates[dates.length-1],'day')[1]):null
}

type CardData={blocks:Block[];links:Link[];notes:Note[];attachmentCount:number|null}
export function LogbookCard({book,blocks,links,notes,attachmentCount,onOpen,management}:CardData & {book:Archive;onOpen:()=>void;management?:ReactNode}){
  const stats=totals(blocks)
  const today=seoulDateTime(new Date()).date
  const week=Array.from({length:7},(_,i)=>{
    const day=new Date(Date.parse(today)+(i-6)*86400000).toISOString().slice(0,10)
    return {day,minutes:summarizeTime(blocks,...periodBounds(day,'day')).activityMinutes}
  })
  const recent=entries(blocks,links,notes,true).find(e=>e.day)
  const peak=Math.max(1,...week.map(day=>day.minutes))
  return <li className="phase-logbook-card"><div className="logbook-group-heading"><PixelButton icon="journal" onClick={onOpen}>{book.title}</PixelButton>{management}</div>
    <p>누적 활동 {minutes(stats?.activityMinutes??0)} · 원본 Block {blocks.length}개</p>
    {stats?.groups.map(g=><small key={g.id}>{categories.find(c=>c.id===g.id)?.label??'미분류'} {Math.round(100*g.minutes/stats.activityMinutes)}% </small>)}
    {attachmentCount!==null && <p>첨부 자료 {attachmentCount}개</p>}
    <details><summary>최근 7일 · {minutes(week.reduce((sum,d)=>sum+d.minutes,0))}</summary>
      {week.map(d=><div key={d.day}>{d.day} · {minutes(d.minutes)}</div>)}</details>
    <div className="phase-week-chart" aria-hidden="true">
      {week.map(day=><span key={day.day} title={day.day+' · '+minutes(day.minutes)}>
        <i style={{height:day.minutes/peak*100+'%'}}/>
      </span>)}
    </div>
    <p>{recent?'최근 기록 · '+recent.day+' · '+(recent.kind==='note'?recent.note.title:recent.block.activityName||recent.block.place):'날짜가 있는 최근 기록이 없어요.'}</p>
  </li>
}

export function LogbookDetail({book,blocks,links,notes,busy,change,management,onOpenBlock,blockExtras}:{
  book:Archive; blocks:Block[]; links:Link[]; notes:Note[]; busy:boolean; change:Change; management:ReactNode; blockExtras?:(block:Block)=>ReactNode; onOpenBlock:(block:Block,element:HTMLElement)=>void
}){
  const [newest,setNewest]=useState(book.kind!=='travel')
  const [compact,setCompact]=useState(false)
  const [draft,setDraft]=useState<Draft|null>(null)
  const feed=entries(blocks,links,notes,newest)
  const stats=book.kind==='collection'?totals(blocks):null
  const days=dailyActivity(book.kind==='collection'?blocks:[])
  const chartDate=[...days.keys()].sort().at(-1)??seoulDateTime(new Date()).date
  const focusedMs=blocks.reduce((sum,b)=>sum+(b.sources??[]).reduce((ms,s)=>ms+(s.focusedMs??0),0),0)
  const reading=book.kind==='reading'
  const travel=book.kind==='travel'
  const logTitle=travel?'Travel Blog':reading?'Reading Log':'Activity Log'
  const locked=busy||draft!==null
  function form(){
    if(!draft)return null
    return <form className="logbook-editor" onSubmit={async e=>{
      e.preventDefault()
      const values=new FormData(e.currentTarget)
      const body={title:values.get('title'),content:values.get('content')}
      const saved=draft.note ? await change('notes','PATCH',body,draft.note.id)
        : await change('notes','POST',{...body,archive_id:book.id,...(draft.link?
            {anchor_link_id:draft.link.id,placement:draft.side}:{record_date:values.get('day')||null})})
      if(saved)setDraft(null)
    }}>
      <label>제목<input autoFocus name="title" maxLength={160} required defaultValue={draft.note?.title}/></label>
      {!draft.link&&!draft.note && <label>기록일<input name="day" type="date" defaultValue={seoulDateTime(new Date()).date}/></label>}
      <label>본문<textarea name="content" rows={4} maxLength={20000} required defaultValue={draft.note?.content}/></label>
      <div><button disabled={busy}>글 저장</button> <button type="button" disabled={busy} onClick={()=>setDraft(null)}>취소</button></div>
    </form>
  }
  return <section className="logbook-detail" aria-label={book.title+' 상세'}>
    {!reading&&<header><h3>{book.title}</h3></header>}
    <div className="logbook-columns"><aside>
      {book.kind==='collection'&&<><h4>활동 통계</h4><strong className="logbook-total">{minutes(stats?.activityMinutes??0)}</strong><span>누적 활동 시간</span>
      <dl><dt>실제 경과 시간</dt><dd>{minutes(stats?.elapsed??0)}</dd><dt>Focus 집중 시간</dt><dd>{duration(focusedMs)}</dd><dt>활동 일수</dt><dd>{days.size}일</dd><dt>활동 횟수 (원본 Block)</dt><dd>{blocks.length}회</dd>
      <dt>Block당 평균 활동 시간</dt><dd>{blocks.length?(Math.round((stats?.activityMinutes??0)*10/blocks.length)/10).toLocaleString()+'분':'—'}</dd><dt>직접 쓴 글</dt><dd>{notes.length}개</dd></dl>
      {stats?.groups.map(g=><div className="logbook-category" key={g.id}><span>{categories.find(c=>c.id===g.id)?.label??'미분류'}</span><meter aria-label={g.id+' 누적 비율'} value={g.minutes} max={stats.activityMinutes}/><small>{Math.round(100*g.minutes/stats.activityMinutes)}%</small></div>)}
      <LogbookActivityCalendar days={days} anchor={chartDate}/></>}
      {management}
    </aside><section className="logbook-feed" aria-label={logTitle}>
      <header><h4><PixelIcon name="journal"/>{logTitle}</h4><div><select aria-label="기록 정렬" value={newest?'new':'old'} onChange={e=>setNewest(e.target.value==='new')}><option value="new">최신순</option><option value="old">오래된순</option></select>
        {['Blog','List'].map((label,i)=><button key={label} aria-pressed={compact===Boolean(i)} onClick={()=>setCompact(Boolean(i))}>{label}</button>)}</div></header>
      <button disabled={locked} onClick={()=>setDraft({})}>{travel?'+ 여행 노트':reading?'+ 독서 노트':'+ 독립 글'}</button>
      {draft&&!draft.note&&!draft.link&&form()}
      {!feed.length && <p>연결한 Block과 직접 쓴 글이 여기에 모입니다.</p>}
      {feed.map((entry,i)=><Fragment key={entry.kind+entry.id}>
        {(!i||feed[i-1].day!==entry.day)&&<h5>{entry.day||'날짜 미지정'}</h5>}
        {entry.kind==='block'?<>
          {draft?.link?.id===entry.link.id && draft.side==='before' && form()}
          <article className="logbook-block">
            <small>{reading?(isReading(entry.block)?'독서 활동':'책 관련 활동'):'Block'} · {entry.block.startAccuracy==='estimated'?'약 ':''}{entry.time} – {entry.block.startDate!==entry.block.endDate && entry.block.endDate+' '}{entry.block.endAccuracy==='estimated'?'약 ':''}{entry.block.endTime}</small>
            <h6><button disabled={locked} onClick={e=>onOpenBlock(entry.block,e.currentTarget)}>{entry.block.activityName||entry.block.place||'장소 기록'}</button></h6><DuringRoute block={entry.block}/>
            {!compact&&<>{entry.block.place&&entry.block.activityName&&(!travel || !entry.block.placeId)&&<p className="phase-record-meta">{entry.block.place}</p>}
              {entry.block.memo&&<p>{entry.block.memo}</p>}{blockExtras?.(entry.block)}{visibleDetails(entry.block.details).map(([k,v])=>v&&<p className="phase-record-meta" key={k}>{k} · {v}</p>)}</>}
            <footer>{!travel&&(['before','after'] as const).map(side=><button disabled={locked} key={side} onClick={()=>setDraft({link:entry.link,side})}>{side==='before'?'앞에 글 추가':'뒤에 글 추가'}</button>)}
              <button disabled={locked} onClick={()=>{if(window.confirm('이 기록의 Block 연결을 해제할까요? 직접 쓴 글은 남습니다.'))void change('links','DELETE',undefined,entry.link.id)}}>연결 해제</button></footer>
          </article>
          {draft?.link?.id===entry.link.id && draft.side==='after' && form()}
        </>:<article className="logbook-note"><small>직접 쓴 글</small>
          {draft?.note?.id===entry.id?form():<><h6>{entry.note.title}</h6>{!compact&&<p>{entry.note.content}</p>}
            <footer><button disabled={locked} onClick={()=>setDraft({note:entry.note})}>수정</button>
            <button disabled={locked} onClick={()=>{if(window.confirm('이 글을 삭제할까요?'))void change('notes','DELETE',undefined,entry.id)}}>삭제</button></footer></>}
        </article>}
      </Fragment>)}
    </section></div>
  </section>
}
