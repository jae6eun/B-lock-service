import { PixelIcon } from './PixelIcon'
import {DuringRoute} from './TravelRoute'
import { combinedMemo, endpoints, isTravelBlock, visibleDetails } from './blockDetails'
import type { Archive } from './workspaceApi'
import {TravelRoute} from './TravelRoute'
import {Fragment,useEffect,useRef,useState,type PointerEvent} from 'react'
import {getTimelineSegments,type Block} from './block'
import {blogRequest,type BlogDay,type BlogEntry} from './blogApi'
import {RichText,RichTextEditor} from './RichTextEditor'
import {BlogPhoto} from './BlogPhoto'
import {PlaceLabel} from './PlaceLabel'
import './DailyBlog.css'

type Props={onOpenArchive?:(archive:Archive)=>void;onOpenPlace?:(place:{id:string|null;name:string})=>void;onEditingChange?:(editing:boolean)=>void;editorial?:boolean;archives?:Archive[];onMetadataChange:()=>void;token:string;selectedId?:string;detail?:boolean;highlights?:string[];blocks:Block[];date:string;onOpen:(block:Block,el:HTMLElement)=>void}
type Draft={id:string;before:string|null;blockId:string|null;kind:'text'|'photo';html:string;file?:File;editing?:BlogEntry}
export function DailyBlog(props:Props){return <DayJournal key={props.date} {...props}/>}
function BlogInsert({disabled,onSelect}:{disabled:boolean;onSelect:(kind:Draft['kind'])=>void}){
  const disclosure=useRef<HTMLDetailsElement>(null)
  const trigger=useRef<HTMLElement>(null)
  function close(restoreFocus:boolean){
    if(disclosure.current)disclosure.current.open=false
    if(restoreFocus)trigger.current?.focus()
  }
  return <details ref={disclosure} className="blog-insert" onToggle={event=>{
    const menu=event.currentTarget
    if(!menu.open || !trigger.current)return
    const options=menu.querySelector<HTMLElement>('.blog-insert-menu')
    if(!options)return
    const bounds=trigger.current.getBoundingClientRect()
    const panel=menu.closest('.home-story')?.getBoundingClientRect()
    const bottom=Math.min(panel?.bottom ?? window.innerHeight,window.innerHeight)-2
    const top=Math.max(panel?.top ?? 0,0)+2
    const menuHeight=options.getBoundingClientRect().height
    menu.toggleAttribute('data-open-up',menuHeight>bottom-bounds.bottom && bounds.top-top>bottom-bounds.bottom)
    options.style.removeProperty('translate')
    const placed=options.getBoundingClientRect()
    const offset=Math.min(bottom-placed.bottom,Math.max(0,top-placed.top))
    if(offset)options.style.translate=`0 ${offset}px`
  }}
    onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))close(false)}}
    onKeyDown={event=>{
      if(event.key==='Escape' && event.currentTarget.open){
        event.stopPropagation()
        close(true)
      }
    }}>
    <summary ref={trigger} aria-label="기록 사이에 추가" aria-disabled={disabled || undefined}
      onClick={event=>{if(disabled)event.preventDefault();else trigger.current?.focus({preventScroll:true})}}><PixelIcon name="add"/></summary>
    <div className="blog-insert-menu" onMouseDown={event=>event.preventDefault()}>
      <button type="button" disabled={disabled} onClick={()=>{close(false);onSelect('text')}}>글 추가</button>
      <button type="button" disabled={disabled} onClick={()=>{close(false);onSelect('photo')}}>사진 추가</button>
    </div>
  </details>
}
function DayJournal({editorial,date,blocks,token,detail,selectedId,highlights,onOpen,onMetadataChange,onEditingChange,onOpenArchive,onOpenPlace,archives=[]}:Props){
  const segments=getTimelineSegments(blocks,date)
  const archiveById = new Map(archives.map(archive => [archive.id, archive]))
  const blockIds=segments.map(s=>s.block.id).join(',')
  const [day,setDay]=useState<BlogDay|null>(null)
  const [draft,setDraft]=useState<Draft|null>(null)
  const [title,setTitle]=useState<string|null>(null)
  const [error,setError]=useState('')
  const [revision,reload]=useState(0)
  const [busy,setBusy]=useState(false)
  const [pendingRemoval,setPendingRemoval]=useState<BlogEntry|null>(null)
  const [removeWhole,setRemoveWhole]=useState(false)
  const [pairing,setPairing]=useState<string|null>(null)
  const [clock,setClock]=useState(()=>Date.now())
  useEffect(()=>{
    const delays=(day?.undo??[]).map(item=>Date.parse(item.until)).filter(end=>end>clock).map(end=>Math.max(0,end-Date.now()))
    if(!delays.length)return
    const timer=setTimeout(()=>setClock(Date.now()),Math.min(...delays)+1)
    return ()=>clearTimeout(timer)
  },[day,clock])
  const removalDialog=useRef<HTMLDialogElement>(null)
  const lock=useRef(false)
  const selected=useRef<HTMLElement>(null)
  const gesture=useRef<{pointer:number; x:number; y:number; dragged:boolean}|null>(null)
  const suppressClick=useRef(false)
  const [target,setTarget]=useState<string|undefined>()
  const [moving,setMoving]=useState<string|null>(null)
  const editing=!!draft || title!==null || busy || moving!==null || pendingRemoval!==null
  useEffect(()=>{
    onEditingChange?.(editing)
    return ()=>onEditingChange?.(false)
  },[editing,onEditingChange])
  useEffect(()=>{
    const controller=new AbortController()
    blogRequest(token,date,{signal:controller.signal}).then(r=>r.json()).then((value:BlogDay)=>{
      if(!controller.signal.aborted){setDay(current=>current && current.revision>value.revision?current:value);setError('')}
    }).catch(()=>{if(!controller.signal.aborted)setError('Blog를 불러오지 못했어요.')})
    return ()=>controller.abort()
  },[token,date,revision,blockIds])
  useEffect(()=>{selected.current?.scrollIntoView({block:'nearest',inline:'nearest'})},[selectedId,date,blockIds,day])
  const entries=day?.entries??[]
  const flow:{id:string;block?:Block;entry?:BlogEntry}[]=[]
  const byId=new Map(entries.map(entry=>[entry.id,entry]))
  const linkedTexts=new Set(entries.flatMap(entry=>entry.textId && byId.has(entry.textId)?[entry.textId]:[]))
  const slots=new Map<number,BlogEntry[]>()
  for(const e of entries.filter(e=>!e.blockId && !linkedTexts.has(e.id))){
    const slot=Math.min(e.slot,segments.length)
    if(!slots.has(slot))slots.set(slot,[])
    slots.get(slot)!.push(e)
  }
  for(let slot=0;slot<=segments.length;slot++){
    for(const entry of slots.get(slot)??[])flow.push({id:'e'+entry.id,entry})
    if(slot<segments.length){const block=segments[slot].block;flow.push({id:'b'+block.id,block})}
  }
  function order(id:string,before:string|null){
    const keys=flow.map(i=>i.id).filter(key=>key!=='e'+id)
    const index=before===null?keys.length:keys.indexOf(before)
    if(index<0)throw new Error('삽입 위치가 바뀌었어요. 위치를 다시 선택하세요.')
    keys.splice(index,0,'e'+id)
    let slot=0
    return keys.flatMap(key=>{if(key.startsWith('b')){slot++;return []}const id=key.slice(1);const textId=byId.get(id)?.textId;return textId && byId.has(textId)?[{id,slot},{id:textId,slot}]:[{id,slot}]})
  }
  async function run(action:()=>Promise<void>){
    if(lock.current)return
    lock.current=true;setBusy(true);setError('')
    try{await action()}catch(e){setError(e instanceof Error?e.message:'저장에 실패했어요.')}
    finally{lock.current=false;setBusy(false)}
  }
  async function write(change:object){
    if(!day)throw new Error('Blog를 먼저 불러오세요.')
    const response=await blogRequest(token,date,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({expected:day.revision,change})})
    const updated:BlogDay=await response.json()
    setDay(updated)
    if(updated.title!==day.title || updated.starred!==day.starred)onMetadataChange()
  }
  async function cleanup(photo?:string|null){
    if(!photo)return
    try{await blogRequest(token,'photos/'+photo,{method:'DELETE'})}
    catch{setError('기록 변경은 저장했어요. 사용하지 않는 사진 파일은 이후 조회에서 다시 정리합니다.')}
  }
  function start(before:string|null,kind:Draft['kind'],blockId:string|null=null,editing?:BlogEntry){
    setDraft({id:editing?.id??crypto.randomUUID(),before,kind,blockId,html:editing?.body??'',editing})
    setMoving(null);setError('')
  }
  function save(){
    if(!draft)return
    void run(async()=>{
      let photo:string|null=null
      if(draft.kind==='photo'){
        if(!draft.file)throw new Error('사진을 선택하세요.')
        if(draft.file.size>3145728)throw new Error('사진은 3MB까지 첨부할 수 있어요.')
        const uploaded=await blogRequest(token,'photos',{method:'POST',headers:{'Content-Type':draft.file.type},body:draft.file})
        photo=(await uploaded.json()).photo
      }else if(!draft.html.trim())throw new Error('글 내용을 입력하세요.')
      await write({op:'save',editing:!!draft.editing,id:draft.id,blockId:draft.blockId,photo,body:photo?null:draft.html,previousPhoto:draft.editing?.photo,
        ...(!draft.editing && !draft.blockId && {order:order(draft.id,draft.before)})})
      setDraft(null)
      if(draft.editing?.photo!==photo)await cleanup(draft.editing?.photo)
    })
  }
  function requestRemoval(entry:BlogEntry,whole=false){
    setRemoveWhole(whole)
    setPendingRemoval(entry)
    removalDialog.current?.showModal()
  }
  function confirmRemoval(){
    if(!pendingRemoval)return
    const {id,photo}=pendingRemoval
    removalDialog.current?.close()
    void run(async()=>{await write({op:removeWhole?'removeRow':'remove',id,previousPhoto:photo});if(pendingRemoval.blockId)await cleanup(photo)})
  }
  function move(id:string,before:string|null){
    if(before==='e'+id)return
    void run(async()=>{await write({op:'move',id,order:order(id,before)});setMoving(null)})
  }
  // 포인터 캡처로 손잡이를 벗어나도 종료를 받는다. 목적지는 같은 Blog 안의 삽입 위치다.
  function dropTarget(event:PointerEvent<HTMLButtonElement>){
    const journal=event.currentTarget.closest('.daily-blog')
    if(!journal?.contains(document.elementFromPoint(event.clientX,event.clientY)))return undefined
    let nearest:string|undefined
    let distance=Infinity
    for(const gap of journal.querySelectorAll<HTMLElement>('[data-blog-before]')){
      const rect=gap.getBoundingClientRect()
      const delta=Math.abs(event.clientY-(rect.top+rect.height/2))
      if(delta<distance){distance=delta;nearest=gap.dataset.blogBefore}
    }
    return nearest
  }
  function track(event:PointerEvent<HTMLButtonElement>){
    const current=gesture.current
    if(!current || current.pointer!==event.pointerId)return
    if(Math.hypot(event.clientX-current.x,event.clientY-current.y)>4)current.dragged=true
    if(current.dragged)setTarget(dropTarget(event))
  }
  function editor(){
    if(!draft)return null
    return <fieldset key={draft.id} disabled={busy} className="blog-composer">
      <legend>{draft.kind==='text'?'글':'사진'} {draft.editing?'수정':'추가'}</legend>
      {draft.kind==='text'?<RichTextEditor disabled={busy} initial={draft.html} onChange={html=>setDraft({...draft,html})}/>:
        <label>사진 선택 (JPEG, PNG, WebP · 최대 3MB)<input type="file" accept="image/jpeg,image/png,image/webp"
          onChange={e=>setDraft({...draft,file:e.target.files?.[0]})}/></label>}
      <button onClick={save}>{busy?'저장 중…':'저장'}</button> <button onClick={()=>setDraft(null)}>취소</button>
    </fieldset>
  }
  function gap(before:string|null){
    if(!detail||!day)return null
    if(draft && !draft.blockId && !draft.editing && draft.before===before)return editor()
    if(draft && !editorial)return null
    return <div className="blog-gap" data-blog-before={before??''} data-target={target===(before??'')||undefined}>
      {moving?<button disabled={busy} onClick={()=>move(moving,before)}>여기로 이동</button> : editorial
        ? !draft && <BlogInsert disabled={busy} onSelect={kind=>start(before,kind)}/>
        : <>
        <button disabled={busy || !!draft} onClick={()=>start(before,'text')}>{editorial ? <PixelIcon name="add"/> : '+ '}글</button>
        <button disabled={busy || !!draft} onClick={()=>start(before,'photo')}>{editorial ? <PixelIcon name="add"/> : '+ '}사진</button></>}
    </div>
  }
  function content(entry:BlogEntry,secondary=false){
    if(draft?.editing?.id===entry.id)return editor()
    return <div className="blog-content" data-blog-media={entry.photo ? (entry.body ? 'mixed' : 'photo') : 'text'} data-moving={moving===entry.id || undefined}>
      <div className="blog-entry-layout">
        {entry.body && <div className="blog-entry-text"><RichText value={entry.body}/></div>}
        {entry.photo && <div className="blog-entry-photo"><BlogPhoto key={entry.photo} photo={entry.photo} token={token}/></div>}
      </div>
      {detail && !draft && <div className="blog-actions">
        <button aria-label="수정" title="수정" disabled={busy} onClick={()=>start(null,entry.photo?'photo':'text',entry.blockId,entry)}>{editorial ? <PixelIcon name="edit"/> : '수정'}</button>
        {!entry.blockId && !secondary && <button disabled={busy} className="blog-grip" aria-label={moving===entry.id ? '이동 취소' : '위치 이동'} title="끌어서 이동하거나 눌러 위치 선택"
          onPointerDown={event=>{
            if(!event.isPrimary || event.button!==0)return
            suppressClick.current=false
            gesture.current={pointer:event.pointerId,x:event.clientX,y:event.clientY,dragged:false}
            event.currentTarget.setPointerCapture(event.pointerId)
          }}
          onPointerMove={track}
          onPointerUp={event=>{
            const current=gesture.current
            if(!current || current.pointer!==event.pointerId)return
            track(event)
            if(current.dragged){
              suppressClick.current=true
              const before=dropTarget(event)
              if(before!==undefined)move(entry.id,before||null)
            }
            gesture.current=null
            setTarget(undefined)
          }}
          onLostPointerCapture={()=>{gesture.current=null;setTarget(undefined)}}
          onClick={event=>{
            if(!suppressClick.current || event.detail===0)setMoving(moving===entry.id?null:entry.id)
            suppressClick.current=false
          }}>{editorial ? <PixelIcon name={moving===entry.id ? 'close' : 'move'}/> : moving===entry.id?'이동 취소':'위치 이동'}</button>}
        <button aria-label="삭제" title="삭제" disabled={busy || (!entry.blockId && !day?.undo)} onClick={()=>requestRemoval(entry)}>{editorial ? <PixelIcon name="delete"/> : '삭제'}</button>
      </div>}
    </div>
  }
  function independent(entry:BlogEntry){
    const text=entry.textId?byId.get(entry.textId):undefined
    const mutate=(change:object)=>void run(async()=>{await write(change);setPairing(null)})
    const available=entries.filter(other=>other.body && !other.blockId && !linkedTexts.has(other.id))
    return <div>
      <div className={text?'blog-paired-row':undefined}>{content(entry)}{text&&content(text,true)}</div>
      {detail && day?.undo && !draft && entry.photo && (text?<div className="blog-pair-actions">
        <button disabled={busy} onClick={()=>mutate({op:'unpair',id:entry.id})}>연결 해제</button>
        <button disabled={busy} onClick={()=>requestRemoval(entry,true)}>행 전체 삭제</button>
      </div>:available.length>0 && (pairing===entry.id?<label>연결할 글
        <select autoFocus defaultValue="" disabled={busy} onChange={e=>e.target.value && mutate({op:'pair',id:entry.id,textId:e.target.value})}>
          <option value="">글 선택</option>
          {available.map((other,index)=><option key={other.id} value={other.id}>{index+1}. {other.body?.replace(/<[^>]*>/g,' ').trim().slice(0,70)}</option>)}
        </select><button onClick={()=>setPairing(null)}>취소</button></label>:
        <button disabled={busy} onClick={()=>setPairing(entry.id)}>기존 글 연결</button>))}
    </div>
  }
  const dateAtNoon = new Date(date+'T12:00:00Z')
  const weekdayOptions = { weekday:'long', timeZone:'UTC' } as const
  const weekday = dateAtNoon.toLocaleDateString('ko-KR',weekdayOptions)
  return <section className="journal daily-blog" data-editorial={editorial || undefined}>
    <header><h2>{editorial && <PixelIcon name="journal" />}Daily Blog {!editorial && <time dateTime={date}>{date}</time>}</h2>
    {day && (detail?<button className={editorial ? 'blog-star' : undefined} aria-pressed={day.starred} aria-label="기억할 날짜" disabled={busy}
      onClick={()=>void run(()=>write({op:'meta',starred:!day.starred}))}><span className="blog-star-icon" aria-hidden="true">{day.starred?'★':'☆'}</span>{editorial && <span className="blog-star-label">즐겨찾기</span>}</button>:day.starred&&'★')}</header>
    {editorial && <div className="blog-date">
      <time dateTime={date}>{date.replaceAll('-', '.')}</time>
      <span>{weekday}</span>
    </div>}
    {title!==null?<div className="blog-title-editor"><input aria-label="하루 제목" maxLength={160} value={title} onChange={e=>setTitle(e.target.value)}/>
      <button disabled={busy} onClick={()=>void run(async()=>{await write({op:'meta',title:title.trim()});setTitle(null)})}>제목 저장</button>
      <button disabled={busy} onClick={()=>setTitle(null)}>취소</button></div>:editorial ? day && <div className="blog-day-title">
      {day.title && <h3>{day.title}</h3>}
      {detail && <button type="button" aria-label={day.title ? '제목 수정' : '하루 제목 추가'} title={day.title ? '제목 수정' : '하루 제목 추가'}
        onClick={()=>setTitle(day.title)}><PixelIcon name={day.title ? 'edit' : 'add'}/>{!day.title && '하루 제목 추가'}</button>}
    </div> : <>
      {day?.title && <h3>{day.title}</h3>}{detail&&day&&<button onClick={()=>setTitle(day.title)}>{day.title?'제목 수정':'하루 제목 추가'}</button>}</>}
    {error && <p role="alert">{error} <button disabled={busy} onClick={()=>reload(v=>v+1)}>최신 기록 불러오기</button></p>}
    {!day&&!error&&<p role="status">하루 기록을 불러오는 중…</p>}
    {day&&!flow.length && <p>{date}에 작성한 기록이 없어요.</p>}
    {flow.map(item=>{
      const block=item.block
      const attach = block && detail && day && !draft && <button type="button"
        className={editorial ? 'pixel-blog-attach' : undefined} aria-label="Block 사진 첨부" title="Block 사진 첨부"
        disabled={busy} onClick={()=>start(null,'photo',block.id)}>
        {editorial ? <PixelIcon name="photo"/> : 'Block 사진 첨부'}
      </button>
      return <Fragment key={item.id}>{gap(item.id)}{block?
        <article ref={block.id===selectedId?selected:undefined} aria-current={block.id===selectedId||undefined}
          data-category={block.category ?? 'other'} data-muted={highlights&&!highlights.includes(block.id)||undefined}>
          {editorial ? <div className="pixel-blog-row" data-category={block.category ?? 'other'}>
            <div className="pixel-blog-time">
              <time dateTime={block.startDate+'T'+block.startTime+'+09:00'}
                title={block.startDate+' '+block.startTime}>
                {block.startDate < date ? '전날' : (block.startAccuracy === 'estimated' ? '약 ' : '') + block.startTime}
              </time>
              <time dateTime={block.endDate+'T'+block.endTime+'+09:00'}
                title={block.endDate+' '+block.endTime}>
                {block.endDate > date ? '다음 날' : '– ' + (block.endAccuracy === 'estimated' ? '약 ' : '') + block.endTime}
              </time>
            </div>
            <div className="pixel-blog-title">
              <div className="pixel-blog-title-heading">
                <h3><button onClick={e=>onOpen(block,e.currentTarget)}>{block.activityName || block.place || '장소 기록'}</button></h3>
                {attach}
              </div>
              {!isTravelBlock(block) && (block.placeId || block.place && block.place !== block.activityName) && <small><PixelIcon name="place" />{onOpenPlace ? <button type="button" className="blog-related-link" onClick={()=>onOpenPlace({id:block.placeId??null,name:block.place})}>
                <PlaceLabel id={block.placeId} alias={block.place} textOnly/>
              </button> : <PlaceLabel id={block.placeId} alias={block.place}/>}</small>}
              {isTravelBlock(block) && <TravelRoute block={block} timeline />}
            </div>
            <div className="pixel-blog-memo">
              <ActivityCopy block={block} archives={archiveById} onOpenArchive={onOpenArchive}/>
            </div>
          </div> : <>
          <time>{block.startDate<date?'전날부터':(block.startAccuracy==='estimated'?'약 ':'')+block.startTime} – {block.endDate>date?'다음 날까지':(block.endAccuracy==='estimated'?'약 ':'')+block.endTime}</time>
          <h3><button onClick={e=>onOpen(block,e.currentTarget)}>{block.placeId?<PlaceLabel id={block.placeId} alias={block.place}/>:block.place||block.activityName}</button></h3>
          {(block.place||block.placeId)&&block.activityName&&<p>{block.activityName}</p>}
          {block.duringRoute && <p><DuringRoute block={block}/></p>}
          {isTravelBlock(block) && <p><TravelRoute block={block}/></p>}
          {!!block.people?.length&&<small>함께한 사람 · {block.people.join(', ')}</small>}
          {!!block.menus?.length&&<small>메뉴 · {block.menus.join(', ')}</small>}
          {block.amountKrw!=null&&<small>지출 · {block.amountKrw.toLocaleString('ko-KR')}원</small>}
          {block.memo&&<p className="record-memo">{block.memo}</p>}
          </>}
          {entries.filter(e=>e.blockId===block.id).map(e=><Fragment key={e.id}>{content(e)}</Fragment>)}
          {!editorial && attach}
          {draft?.blockId===block.id&&!draft.editing&&editor()}
        </article>:independent(item.entry!)}</Fragment>
    })}
    {detail && <dialog ref={removalDialog} className="blog-removal" aria-labelledby="blog-removal-label" onClose={()=>setPendingRemoval(null)}>
      <p id="blog-removal-label">{removeWhole ? '연결한 사진과 글을 모두 삭제할까요?' : pendingRemoval?.photo ? '이 사진을 기록에서 삭제할까요?' : '이 글을 삭제할까요?'}</p>
      <div>
        <button type="button" autoFocus onClick={()=>removalDialog.current?.close()}>취소</button>
        <button type="button" disabled={busy} onClick={confirmRemoval}>삭제 확인</button>
      </div>
    </dialog>}
    {detail && day?.undo?.filter(item=>Date.parse(item.until)>clock).map(item=><div key={item.id} role="status">
      기록 삭제됨 <button disabled={busy} onClick={()=>void run(()=>write({op:'undo',id:item.id}))}>삭제 실행 취소</button></div>)}
    {gap(null)}
    {draft && ((draft.before && !flow.some(i=>i.id===draft.before)) ||
      (draft.editing && !entries.some(e=>e.id===draft.editing!.id)) ||
      (draft.blockId && !segments.some(s=>s.block.id===draft.blockId))) &&
      <p>작성 위치의 기록이 이동하거나 삭제됐어요.
        <button onClick={()=>setDraft({...draft,id:crypto.randomUUID(),before:null,editing:undefined,blockId:null})}>입력 내용을 하루 끝에서 계속 작성</button></p>}
  </section>
}


const archiveLabels = { collection:'Logbook', reading:'독서', travel:'여행' }
function ActivityCopy({block,archives,onOpenArchive}:{block:Block;archives:Map<string,Archive>;onOpenArchive?:Props['onOpenArchive']}){
  const memo = combinedMemo(block.memo, block.details)
  const mentions = (block.archiveIds ?? []).flatMap(id => {
    const archive = archives.get(id)
    return archive ? [{key:id, label:archiveLabels[archive.kind], value:archive.title,
      icon:archive.kind==='reading' ? 'learning' : archive.kind==='travel' ? 'place' : 'journal'}] : []
  })
  const notes = visibleDetails(block.details).flatMap(([label,value]) => {
    const routeField = endpoints.includes(label as typeof endpoints[number]) || label.startsWith('이동 수단')
    if (routeField || label==='Quick 원문' || (label==='운동 여부' && value==='아님')) return []
    return [{key:label,label,value,icon:'journal'}]
  })
  const facts = [
    ...(block.people?.length ? [{key:'people',label:'함께한 사람',value:block.people.join(', '),icon:'relationships'}] : []),
    ...(block.menus?.length ? [{key:'menus',label:'메뉴',value:block.menus.join(', '),icon:'meal'}] : []),
    ...(block.amountKrw!=null ? [{key:'amount',label:isTravelBlock(block)?'교통비':'지출',value:block.amountKrw.toLocaleString('ko-KR')+'원',icon:'journal'}] : []),
    ...mentions,...notes,
  ]
  return <>
    {memo && <p className="record-memo">{memo}</p>}
    {(facts.length > 0 || block.duringRoute) && <ul className="blog-extra">
      {block.duringRoute && <li><PixelIcon name="move"/><span><DuringRoute block={block}/></span></li>}
      {facts.map(({key,label,value,icon}) => {
        const archive=archives.get(key)
        return <li key={key}><PixelIcon name={icon}/>{archive && onOpenArchive
          ? <button className="blog-related-link" type="button" onClick={()=>onOpenArchive(archive)}>{label} · {value}</button>
          : <span>{label} · {value}</span>}</li>
      })}
    </ul>}
  </>
}
