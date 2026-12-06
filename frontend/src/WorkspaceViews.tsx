import {PixelButton, PixelInput, PixelNotice, PixelSegmented} from './PixelControls'
import {ClockInput} from './ClockInput'
import {useLogbookFiles} from './useLogbookFiles'
import {ReadingLibrary} from './ReadingLibrary'
import {LogbookFiles} from './LogbookFiles'
import {TravelConnection} from './TravelConnection'
import {canMeasure} from './useFocus'
import {readRepeat} from './planRepeat'
import PlanRepeatFields from './PlanRepeatFields'
import {TravelLibrary} from './TravelLibrary'
import {LogbookCard,LogbookDetail} from './LogbookDetail'
import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import type { Block } from './block'
import { seoulDateTime } from './blockApi'
import { useWorkspaceChange, useWorkspaceRows } from './useWorkspace'
import type { Change } from './useWorkspace'
import type { Archive, Link, Note, Plan, Resource } from './workspaceApi'

const planNames: Record<Plan['kind'], string> = { schedule:'Schedule', activity: 'Schedule', event: 'Schedule', deadline: 'Deadline', task: 'Schedule' }
const sortedPlans = (plans: Plan[]) => [...plans].sort((a, b) =>
  (a.day ?? '9999').localeCompare(b.day ?? '9999') || (a.start_time ?? '').localeCompare(b.start_time ?? '') || a.title.localeCompare(b.title))

function includesPlanDay(plan:Plan,day:string){
  if(!plan.day || day<plan.day)return false
  if(day===plan.day)return true
  return plan.draft?.allDay===true && (Date.parse(day)-Date.parse(plan.day))/86400000<=(plan.draft.endOffset??0)
}

export function PlansPreview({ plans, upcoming, onOpen }: { plans: Plan[]; upcoming?: boolean; onOpen: () => void }) {
  const today = seoulDateTime(new Date()).date
  const entries = sortedPlans(plans).filter(plan => !plan.done && (upcoming ? plan.day && plan.day > today : includesPlanDay(plan,today)))
  return <section className="surface feature-status">
    <h3>{upcoming ? '다가오는 일정' : '오늘의 일정'}</h3>
    {entries.length ? <ul className="plain-records">{entries.slice(0, 5).map(plan => <li key={plan.id}>
      {upcoming && plan.day + ' · '}{plan.start_time?.slice(0, 5)} {plan.title} <small>{planNames[plan.kind]}</small>
    </li>)}</ul> : <p>{upcoming ? '다가오는 일정이 없어요.' : '오늘 잡힌 계획이 없어요.'}</p>}
    {upcoming && <button type="button" onClick={onOpen}>Planner 열기</button>}
  </section>
}

function Scope(){return <label>적용 범위<select name="scope"><option value="one">이 회차</option><option value="future">이후 회차 포함</option><option value="all">전체 회차</option></select></label>}
function planBody(p:Plan){return {kind:p.kind,title:p.title,day:p.day,start_time:p.start_time?.slice(0,5)??null,end_time:p.end_time?.slice(0,5)??null,done:p.done}}

export function PlanForm({ archives,plan, busy, onSubmit }: { archives:Archive[]; plan?: Plan; busy: boolean; onSubmit: (body: object) => Promise<boolean> }) {
  const [travelDay,setTravelDay]=useState(plan?.day??'')
  const [lastDay,setLastDay]=useState('')
  const [isDue,setIsDue]=useState(plan?.kind==='deadline')
  const [chosenIds,chooseIds]=useState<string[]>()
  const ids=chosenIds??plan?.draft?.archiveIds??[]
  const end=travelDay?new Date(Date.parse(travelDay)+(plan?.draft?.endOffset??0)*86400000).toISOString().slice(0,10):''
  const [showScope,setShowScope]=useState(false)
  const [reset,setReset]=useState(0)
  const [error,setError]=useState('')
  return <form className="compact-editor" onChange={event => {
    if (!plan?.series_id) return
    const inputs=Array.from(event.currentTarget.querySelectorAll<HTMLInputElement>('input'))
    setShowScope(inputs.some(input => ['title','place','day','due','start_time','end_time','dueTime','lastDay'].includes(input.name) && input.value!==input.defaultValue))
  }} onSubmit={async event => {
    event.preventDefault()
    const form=event.currentTarget
    const data=new FormData(form)
    const due=data.get('due'), scheduled=data.get('day')
    if (due && scheduled || data.get('dueTime') && !due) {setError('수행일 또는 마감일 중 하나를 입력하세요. 마감 시각에는 마감일이 필요해요.');return}
    const start=data.get(due?'dueTime':'start_time') || null
    const end=data.get('end_time') || null
    if (due && (end || data.get('start_time'))) {setError('마감에는 마감 시각만 입력하세요.');return}
    const kind=due?'deadline':'schedule'
    const price=String(data.get('amount')??'')
    if(price && (!/^\d+$/.test(price)||!Number.isSafeInteger(Number(price)))){setError('지출은 0 이상의 정수로 입력하세요.');return}
    const names=(key:string)=>String(data.get(key)??'').split(',').map(n=>n.trim()).filter(Boolean)
    const draft={...plan?.draft,...(plan && plan.title!==data.get('title') && {activityName:String(data.get('title'))}),place:String(data.get('place')??''),memo:String(data.get('memo')??''),people:names('people'),menus:names('menus'),amountKrw:price===''?null:Number(price)}
    if(chosenIds && !due){
      draft.archiveIds=chosenIds
      draft.details={...draft.details,'여행 연결 선택':'직접'}
      delete draft.details['자동 연결 여행']
    }
    if(plan?.draft?.allDay){
      const offset=(Date.parse(String(data.get('lastDay')))-Date.parse(String(scheduled)))/86400000
      if(!Number.isInteger(offset) || offset<0){setError('시작일과 종료일을 순서대로 입력하세요.');return}
      draft.endOffset=offset
    }
    const changedPlan = plan?.draft?.endOffset!==draft.endOffset || !plan || plan.title!==data.get('title') || (plan.draft?.place??'')!==draft.place || plan.day!==(due||scheduled||null) ||
      (plan.start_time?.slice(0,5)??null)!==start || (plan.end_time?.slice(0,5)??null)!==end || (plan.kind==='deadline')!==!!due
    let rule
    try {rule=readRepeat(form)} catch(err){setError((err as Error).message);return}
    const body={kind,draft,title:data.get('title'),day:due||scheduled||null,start_time:start,end_time:end,
      ...(plan && {done:plan.done}), ...(plan?.series_id && {scope:changedPlan ? data.get('scope') ?? 'one' : 'one'}),
      ...(rule && {rule})}
    setError('')
    if(await onSubmit(body) && !plan){form.reset();chooseIds(undefined);setTravelDay('');setLastDay('');setIsDue(false);setReset(n=>n+1)}
  }}>
    {!isDue && <><TravelConnection archives={archives} ids={ids} start={travelDay} end={lastDay||end} auto={!plan && !chosenIds}
      change={(id,checked)=>chooseIds(checked?[...new Set([...ids,id])]:ids.filter(value=>value!==id))}/>
      {archives.some(a=>a.kind==='travel' && !ids.includes(a.id)) && <details><summary>여행 직접 선택</summary>
        {archives.filter(a=>a.kind==='travel' && !ids.includes(a.id)).map(a=><button type="button" key={a.id}
          onClick={()=>chooseIds([...ids,a.id])}>{a.title} 연결</button>)}
      </details>}</>}
    <label>제목<input name="title" defaultValue={plan?.title} required maxLength={160}/></label>
    <label>예정 장소<input name="place" defaultValue={plan?.draft?.place}/></label>
    <details><summary>이번 회차의 경험 정보</summary>
      <label>사람<input name="people" defaultValue={plan?.draft?.people?.join(', ')}/></label>
      <label>메뉴<input name="menus" defaultValue={plan?.draft?.menus?.join(', ')}/></label>
      <label>지출<input name="amount" inputMode="numeric" defaultValue={plan?.draft?.amountKrw??''}/></label>
      <label>메모<textarea name="memo" defaultValue={plan?.draft?.memo??''}/></label>
    </details>
    <label>수행일<input type="date" name="day" onInput={e=>setTravelDay(e.currentTarget.value)} required={plan?.draft?.allDay} defaultValue={plan?.kind!=='deadline'?plan?.day??'':''}/></label>
    {plan?.draft?.allDay && plan.day ? <label>종일 종료일 (포함)<input type="date" name="lastDay" onInput={e=>setLastDay(e.currentTarget.value)} required defaultValue={new Date(Date.parse(plan.day)+(plan.draft.endOffset??0)*86400000).toISOString().slice(0,10)}/></label>:<>
    <label>시작<ClockInput name="start_time" defaultValue={plan?.kind!=='deadline'?plan?.start_time?.slice(0,5):''}/></label>
    <label>종료<ClockInput name="end_time" defaultValue={plan?.end_time?.slice(0,5)}/></label>
    <label>마감일<input type="date" name="due" onInput={e=>setIsDue(!!e.currentTarget.value)} defaultValue={plan?.kind==='deadline'?plan.day??'':''}/></label>
    <label>마감 시각<ClockInput name="dueTime" defaultValue={plan?.kind==='deadline'?plan.start_time?.slice(0,5):''}/></label></>}
    {!plan && <PlanRepeatFields key={reset}/>}
    {plan?.series_id && showScope && <Scope/>}{error && <p role="alert">{error}</p>}
    <button type="submit" disabled={busy}>{plan ? '수정 저장' : '계획 추가'}</button>
  </form>
}

const plannerGroups = ['지난 미완료','오늘','다가오는 일정','날짜 미정','완료','미수행'] as const
type PlannerGroup = typeof plannerGroups[number]
const plannerFilters = ['전체','미완료','완료'] as const

function plannerGroup(plan:Plan, now:ReturnType<typeof seoulDateTime>):PlannerGroup {
  if(plan.outcome==='skipped')return '미수행'
  if(plan.done || plan.outcome==='recorded')return '완료'
  if(!plan.day)return '날짜 미정'
  if(plan.day>now.date)return '다가오는 일정'
  if(plan.draft?.allDay && includesPlanDay(plan,now.date))return '오늘'
  const scheduledTime=plan.start_time?.slice(0,5)
  return plan.day<now.date || (scheduledTime && scheduledTime<now.time) ? '지난 미완료' : '오늘'
}

export function Planner({ archives,selectedId,onSelect,canStart,onPerform, blocks, onRecord, plans, change, busy }: { archives:Archive[]; selectedId?:string;onSelect:(plan:Plan)=>void;canStart:boolean;onPerform:(p:Plan)=>Promise<void>; blocks:Block[]; onRecord:(el:HTMLElement, plan:Plan, block?:Block)=>void; plans: Plan[]; change: Change; busy: boolean }) {
  const [day,setDay]=useState('')
  const [filter,setFilter]=useState<typeof plannerFilters[number]>('전체')
  const [recordError,setRecordError]=useState('')
  const [recording,setRecording]=useState(false)
  const [expanded,setExpanded]=useState('')
  const [editing,edit]=useState('')
  const [adding,setAdding]=useState(false)
  const [now,setNow]=useState(()=>seoulDateTime(new Date()))
  useEffect(()=>{
    const timer=window.setInterval(()=>setNow(seoulDateTime(new Date())),15000)
    return ()=>window.clearInterval(timer)
  },[])
  const visible=new Map<PlannerGroup,Plan[]>(plannerGroups.map(group=>[group,[]]))
  for(const plan of sortedPlans(plans)){
    if(day && !includesPlanDay(plan,day))continue
    const group=plannerGroup(plan,now)
    if(filter==='완료' && group!=='완료')continue
    if(filter==='미완료' && (group==='완료' || group==='미수행'))continue
    visible.get(group)!.push(plan)
  }
  const hasPlans=[...visible.values()].some(rows=>rows.length>0)
  function toggleDone(plan:Plan){
    const reopening=plan.done || plan.outcome==='skipped'
    return change('plans','PATCH',{...planBody(plan),done:!reopening,
      ...(plan.outcome==='skipped' && {outcome:'pending'})},plan.id)
  }
  return <section className="phase-panel planner-panel">
    <header className="phase-header">
      <h2>Planner</h2>
      <PixelButton variant="primary" icon="add" aria-expanded={adding} onClick={()=>{setAdding(!adding);edit('')}}>일정 추가</PixelButton>
    </header>
    <div className="phase-toolbar planner-filters">
      <PixelSegmented label="일정 상태 필터" values={plannerFilters} value={filter} onChange={setFilter}/>
      <PixelInput label="날짜별 보기" type="date" value={day} onInput={event=>setDay(event.currentTarget.value)} />
      {day && <PixelButton onClick={()=>setDay('')}>날짜 해제</PixelButton>}
      <small>{day ? day+'에 해당하는 일정' : '전체 날짜'} · 한국 시간</small>
    </div>
    {recordError && <PixelNotice kind="error">{recordError}</PixelNotice>}
    {adding && <PlanForm archives={archives} busy={busy} onSubmit={async body=>{
      const saved=await change('plans','POST',body)
      if(saved)setAdding(false)
      return saved
    }}/>}
    {!hasPlans && <p>현재 조회 조건에 맞는 일정이 없어요.</p>}
    {plannerGroups.map(group=>{
      const rows=visible.get(group)!
      if(!rows.length)return null
      return <details className="planner-group" key={group} data-group={group} open={group!=='완료' && group!=='미수행'}>
        <summary>{group} <span>{rows.length}</span></summary>
        <ul className="phase-plans">{rows.map(plan=>{
          const recorded=plan.outcome==='recorded'
          const skipped=group==='미수행'
          const completed=group==='완료'
          const open=expanded===plan.id
          const toggle=()=>{setExpanded(open?'':plan.id);edit('')}
          return <li key={plan.id} data-focus-selected={selectedId===plan.id || undefined}>
            <div className="planner-row">
              {skipped ? <PixelButton variant="icon" icon="undo" aria-label={plan.title+' 다시 열기'} disabled={busy} onClick={()=>void toggleDone(plan)}/>
                : <input type="checkbox" checked={completed} disabled={busy || recorded} aria-label={plan.title+' 완료'} onChange={()=>void toggleDone(plan)}/>}
              <span className="planner-date">{plan.day?.slice(5)??'날짜 미정'}{plan.start_time && ' '+plan.start_time.slice(0,5)}
                {plan.end_time && '–'+plan.end_time.slice(0,5)}</span>
              <small className="planner-kind" data-kind={plan.kind}>{planNames[plan.kind]}</small>
              <button type="button" className="planner-title" aria-expanded={open} onClick={toggle}>{plan.title}</button>
              <PixelButton variant="icon" aria-expanded={open} aria-label={plan.title+' 더보기'} onClick={toggle}>···</PixelButton>
            </div>
            {open && <div className="planner-detail">
              <p>{plan.day??'날짜 미정'}{plan.draft?.place && ' · '+plan.draft.place}
                {recorded?' · 실제 기록 연결됨':skipped?' · 미수행':plan.outcome==='later'?' · 나중에 확인':''}</p>
              {plan.draft?.memo && <p>{plan.draft.memo}</p>}
              <details className="planner-actions">
                <summary>일정 관리</summary>
                <div className="phase-toolbar">
                  <PixelButton disabled={busy} aria-expanded={editing===plan.id} onClick={()=>{setAdding(false);edit(editing===plan.id?'':plan.id)}}>편집</PixelButton>
                  {!plan.series_id && <PixelButton disabled={busy} onClick={()=>{
                    if(window.confirm('이 계획을 삭제할까요?'))void change('plans','DELETE',undefined,plan.id)
                  }}>삭제</PixelButton>}
                </div>
                {plan.series_id && <form className="phase-toolbar" onSubmit={event=>{
                  event.preventDefault()
                  if(window.confirm('선택한 범위의 계획을 삭제할까요?'))void change('plans','PATCH',{
                    ...planBody(plan),scope:new FormData(event.currentTarget).get('scope'),removing:true,
                  },plan.id)
                }}><Scope/><PixelButton type="submit" disabled={busy}>반복 삭제</PixelButton></form>}
              </details>
              {editing===plan.id && <PlanForm archives={archives} plan={plan} busy={busy} onSubmit={async body=>{
                const saved=await change('plans','PATCH',body,plan.id)
                if(saved)edit('')
                return saved
              }}/>}
              {!completed && !skipped && canMeasure(plan) && <PixelButton disabled={!canStart} aria-pressed={selectedId===plan.id} onClick={()=>onSelect(plan)}>
                {selectedId===plan.id?'Focus 연결됨':'Focus 연결'}
              </PixelButton>}
              {plan.kind!=='deadline' && !recorded && !skipped && <details className="planner-actions">
                <summary>실제 기록 연결</summary>
                <div className="phase-toolbar">
                  <PixelButton disabled={busy || recording} onClick={async()=>{
                    if(!window.confirm('예정 정보를 실제 Block으로 기록할까요?'))return
                    setRecordError('');setRecording(true)
                    try{await onPerform(plan)}catch(error){setRecordError(error instanceof Error?error.message:'기록하지 못했어요.')}finally{setRecording(false)}
                  }}>계획대로 수행</PixelButton>
                  <PixelButton disabled={busy || recording} onClick={event=>onRecord(event.currentTarget,plan)}>수정 후 기록</PixelButton>
                  <select aria-label="기존 실제 기록 선택" disabled={busy || recording} value="" onChange={event=>{
                    const block=blocks.find(item=>item.id===event.target.value)
                    if(block)onRecord(event.currentTarget,plan,block)
                  }}><option value="">기존 Block 선택</option>{blocks.map(block=><option key={block.id} value={block.id}>
                    {block.startDate} {block.startTime} · {block.activityName || block.place}
                  </option>)}</select>
                </div>
                {!completed && <div className="phase-toolbar">
                  <PixelButton disabled={busy} onClick={()=>void change('plans','PATCH',{...planBody(plan),done:true,outcome:'skipped'},plan.id)}>수행하지 않음</PixelButton>
                  {plan.outcome!=='later' && <PixelButton disabled={busy} onClick={()=>void change('plans','PATCH',{...planBody(plan),done:false,outcome:'later'},plan.id)}>나중에 확인</PixelButton>}
                </div>}
              </details>}
            </div>}
          </li>
        })}</ul>
      </details>
    })}
  </section>
}

const modes = {
  Logbooks: { kind: 'collection', title: 'Logbook', note: '독립 문서' },
  Reading: { kind: 'reading', title: '책', note: '독서 노트' },
  Travel: { kind: 'travel', title: '여행', note: '여행 노트' },
} as const

export function ArchiveView({ onLogbookDeleted,onOpenBlock,plans,archiveRevision,onSelect,initialId, page, blocks, token, onArchivesChanged,onLinksChanged }: { onLogbookDeleted:()=>void; onOpenBlock:(block:Block,element:HTMLElement)=>void; onLinksChanged:()=>void; plans:Plan[]; archiveRevision:number; onSelect:(id:string)=>void; initialId:string; page: keyof typeof modes; blocks: Block[]; token: string; onArchivesChanged: () => void }) {
  const archives = useWorkspaceRows(token, 'archives',archiveRevision,page==='Reading')
  const links = useWorkspaceRows(token, 'links',archiveRevision)
  const notes = useWorkspaceRows(token, 'notes',archiveRevision)
  const groups = useWorkspaceRows(token, 'groups')
  const files=useLogbookFiles(token,page==='Logbooks')
  const stores = { archives, links, notes, groups }
  const actions = useWorkspaceChange(token, resource => { if (resource !== 'plans') stores[resource].reload()
    if (resource==='links')onLinksChanged()
    if (page !== 'Travel' && resource === 'links') notes.reload()
    if (resource === 'archives') onArchivesChanged()
    if (resource === 'groups') { archives.reload(); onArchivesChanged() } })
  const [readingYear,setReadingYear]=useState('')
  const groupRows = groups.rows as { id: string; title: string }[]
  const selection=initialId, select=onSelect
  const mode = modes[page]
  const list = (archives.rows as Archive[]).filter(item => item.kind === mode.kind)
  const selected = (archives.rows as Archive[]).find(item=>item.kind===mode.kind && item.id===selection)
  const linked = (links.rows as Link[]).filter(link => link.archive_id === selected?.id)
  const linkedIds = new Set(linked.map(link => link.block_id))
  const available = blocks.filter(block => !linkedIds.has(block.id))
  const name = (block: Block) => `${block.startDate} · ${block.activityName || block.place}`

  function submit(event: FormEvent<HTMLFormElement>, resource: Resource, fields: object) {
    event.preventDefault()
    const form = event.currentTarget
    void actions.change(resource, 'POST', { ...Object.fromEntries(new FormData(form)), ...fields })
      .then(saved => { if (saved) form.reset() })
  }
  const ordered = blocks.filter(block => linkedIds.has(block.id)).sort((a, b) =>
    (a.startDate + a.startTime).localeCompare(b.startDate + b.startTime))
  const linkForm = selected && available.length > 0 && <form key={selected.id} className="compact-editor" onSubmit={event => submit(event, 'links', { archive_id: selected.id })}>
      <label>Block<select name="block_id" required><option value="">기록 선택</option>
        {available.map(block => <option key={block.id} value={block.id}>{name(block)}</option>)}
      </select></label>
      <button disabled={actions.busy}>연결</button>
    </form>
  const tripPlans=page==='Travel' && selected?plans.filter(p=>p.kind!=='deadline' && p.draft?.archiveIds?.includes(selected.id))
    .sort((a,b)=>((a.day??'')+(a.start_time??'')).localeCompare((b.day??'')+(b.start_time??''))):[]
  const tripCandidates=page==='Travel' && selected?.departure_date && selected.end_date?
    available.filter(b=>b.startDate<=selected.end_date! && b.endDate>=selected.departure_date!):[]
  const panels: ReactNode = selected && page==='Logbooks' && <LogbookDetail onOpenBlock={onOpenBlock} key={selected.id} book={selected} blocks={ordered} links={linked}
    notes={(notes.rows as Note[]).filter(n=>n.archive_id===selected.id)} busy={actions.busy} change={actions.change}
    management={<><LogbookFiles book={selected.id} token={token} store={files}/><details><summary>Logbook 관리</summary>
      <form onSubmit={e=>{e.preventDefault();void actions.change('archives','PATCH',{title:new FormData(e.currentTarget).get('title')},selected.id)}}>
        <label>Logbook 이름<input key={selected.title} name="title" required maxLength={160} defaultValue={selected.title}/></label><button disabled={actions.busy}>이름 저장</button>
      </form><label>소속 그룹 <select disabled={actions.busy} value={selected.group_id ?? ''} onChange={event =>
      void actions.change('archives', 'PATCH', { group_id: event.target.value || null }, selected.id)}>
      <option value="">독립 Logbook</option>{groupRows.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
    </select></label>{linkForm}
      <button disabled={actions.busy} onClick={async()=>{
        if(!window.confirm(selected.title+' Logbook과 직접 쓴 글과 전용 첨부 자료를 삭제할까요? 원본 Block은 보존됩니다.'))return
        if(await actions.change('archives','DELETE',undefined,selected.id)){onLinksChanged();onLogbookDeleted();select('')}
        files.reload()
      }}>Logbook 삭제</button></details></>}/>
  const error = (page === 'Logbooks' && groups.error) || archives.error || links.error || notes.error
  const loading = (page === 'Logbooks' && groups.loading) || archives.loading || links.loading || notes.loading
  if(page==='Travel')return <section className="phase-eight phase-panel travel-panel" data-pixel-controls>
    <header className="phase-header"><h2>Travel</h2>{selection&&<PixelButton onClick={()=>select('')}>여행 목록</PixelButton>}</header>
    {actions.error&&<p role="alert">{actions.error}</p>}
    {error?<p role="alert">{error} <button onClick={()=>{archives.reload();links.reload();notes.reload()}}>다시 불러오기</button></p>:
      loading&&!list.length?<p role="status">불러오는 중…</p>:selection&&!selected?<p>이 여행을 열 수 없어요.</p>:
      <TravelLibrary key={selection} trips={list} trip={selected} select={select} blocks={ordered} links={linked}
        notes={(notes.rows as Note[]).filter(n=>n.archive_id===selection)} plans={tripPlans} candidates={tripCandidates}
        token={token} change={actions.change} busy={actions.busy} linkForm={linkForm} onOpenBlock={onOpenBlock}
        onDeleted={()=>{select('');onLinksChanged();onLogbookDeleted()}}/>}
  </section>
  if(page==='Reading')return <section className="phase-eight phase-panel reading-panel" data-pixel-controls>
    <header className="phase-header"><h2>Reading</h2>{selection&&<PixelButton onClick={()=>select('')}>책 목록</PixelButton>}</header>
    {actions.error&&<p role="alert">{actions.error}</p>}
    {error?<p role="alert">{error} <button onClick={()=>{archives.reload();links.reload();notes.reload()}}>다시 불러오기</button></p>:
      loading&&!selected?<p role="status">불러오는 중…</p>:selection&&!selected?<p>이 책을 열 수 없어요.</p>:
      <ReadingLibrary key={selection} year={readingYear} setYear={setReadingYear} books={list} links={links.rows as Link[]} notes={notes.rows as Note[]} blocks={blocks}
        book={selected} select={select} change={actions.change} busy={actions.busy} linkForm={linkForm}
        onOpenBlock={onOpenBlock} onDeleted={()=>{select('');onLinksChanged();onLogbookDeleted()}}/>}
  </section>
  return <section className="phase-eight phase-panel logbooks-panel" data-pixel-controls>
    <header className="phase-header"><h2>Logbooks</h2>
      {selection && <PixelButton onClick={()=>select('')}>Logbook 목록</PixelButton>}
    </header>
    {page==='Logbooks'&&!selected&&files.error&&<p role="alert">{files.error} <button onClick={files.reload}>다시 불러오기</button></p>}
    {actions.error && <p role="alert">{actions.error}</p>}
    {error && <p role="alert">{error} <button type="button" onClick={() => {
      archives.reload(); links.reload(); notes.reload(); groups.reload()
    }}>다시 불러오기</button></p>}
    {loading && !(page === 'Logbooks' && selected) ? <p role="status">기록을 불러오는 중…</p> : !error && (page==='Logbooks' && selection ? panels||<p>이 Logbook을 열 수 없어요.</p> : <>
      <div className="phase-toolbar archive-toolbar">
        <details><summary>그룹 만들기</summary><form className="compact-editor" onSubmit={event => submit(event, 'groups', {})}>
          <label>그룹 이름<input name="title" required maxLength={160} /></label><button disabled={actions.busy}>그룹 추가</button>
        </form></details>
        <details><summary>Logbook 추가</summary>
          <form className="compact-editor" onSubmit={event => {
            const groupId = new FormData(event.currentTarget).get('group_id')
            submit(event, 'archives', { kind: mode.kind, group_id: groupId || null })
          }}>
            <label>{mode.title} 이름<input name="title" required maxLength={160} /></label>
            <label>소속 그룹<select name="group_id">
              <option value="">독립 Logbook</option>
              {groupRows.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select></label>
            <button disabled={actions.busy}>추가</button>
          </form>
        </details>
      </div>
      {[...groupRows.map(item => ({...item, books:list.filter(book=>book.group_id===item.id)})),
        {id:'', title:'독립 Logbook', books:list.filter(book=>!groupRows.some(item=>item.id===book.group_id))}
      ].map(({id,title,books})=><section key={id} className="phase-logbook-group">
        <div className="logbook-group-heading"><h3>{title}</h3>
          {id && <details><summary aria-label={title+' 그룹 더보기'}>더보기</summary>
            <form className="compact-editor" onSubmit={event=>{
              event.preventDefault()
              void actions.change('groups','PATCH',{title:new FormData(event.currentTarget).get('title')},id)
            }}>
              <label>그룹 이름<input key={title} name="title" defaultValue={title} maxLength={160} required/></label>
              <PixelButton type="submit" disabled={actions.busy}>이름 변경</PixelButton>
            </form>
            <PixelButton disabled={actions.busy} onClick={()=>{
              if(window.confirm('그룹을 삭제할까요? 소속 Logbook은 독립 Logbook으로 이동하고 기록과 첨부는 유지됩니다.')){
                void actions.change('groups','DELETE',undefined,id)
              }
            }}>그룹 삭제</PixelButton>
          </details>}
        </div>
        {!books.length ? <p>이 구역에 등록된 Logbook이 없어요.</p> : <ul className="phase-logbooks">{books.map(book=>{
          const bookLinks=(links.rows as Link[]).filter(l=>l.archive_id===book.id)
          const ids=new Set(bookLinks.map(l=>l.block_id))
          return <LogbookCard attachmentCount={files.rows?.filter(file=>file.archive_id===book.id).length??null} key={book.id} book={book} links={bookLinks} blocks={blocks.filter(b=>ids.has(b.id))}
            notes={(notes.rows as Note[]).filter(n=>n.archive_id===book.id)} onOpen={()=>select(book.id)}
            management={<details><summary aria-label={book.title+' 더보기'}>더보기</summary>
              <label>소속 그룹 <select aria-label={book.title+' 소속 그룹'} value={book.group_id ?? ''} disabled={actions.busy}
                onChange={event=>void actions.change('archives','PATCH',{group_id:event.target.value||null},book.id)}>
                <option value="">독립 Logbook</option>
                {groupRows.map(group=><option key={group.id} value={group.id}>{group.title}</option>)}
              </select></label>
            </details>}/>
        })}</ul>}
      </section>)}
    </>)}
  </section>
}
