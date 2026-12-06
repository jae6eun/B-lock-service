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
import { useState } from 'react'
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

export function Planner({ archives,selectedId,onSelect,canStart,onPerform, blocks, onRecord, plans, change, busy }: { archives:Archive[]; selectedId?:string;onSelect:(plan:Plan)=>void;canStart:boolean;onPerform:(p:Plan)=>Promise<void>; blocks:Block[]; onRecord:(el:HTMLElement, plan:Plan, block?:Block)=>void; plans: Plan[]; change: Change; busy: boolean }) {
  const [day, setDay] = useState('')
  const [recordError,setRecordError]=useState('')
  const [recording,setRecording]=useState(false)
  const [editing, edit] = useState('')
  return <section className="surface feature-status">
    <h2>Planner</h2>{recordError && <p role="alert">{recordError}</p>}
    <PlanForm archives={archives} busy={busy} onSubmit={body => change('plans', 'POST', body)} />
    {!plans.length && <p>예정 활동, 일정, 마감 또는 할 일을 추가할 수 있어요.</p>}
    <label>날짜별 보기 <input type="date" value={day} onChange={event => setDay(event.target.value)} /></label>
    <ul className="plain-records">{sortedPlans(plans).filter(plan => !day || includesPlanDay(plan,day)).map(plan => <li key={plan.id} data-focus-selected={selectedId===plan.id || undefined}
      onClick={e=>{if(canStart && canMeasure(plan) && !(e.target as HTMLElement).closest('button,form,input,details,select,label'))onSelect(plan)}}>
      {canMeasure(plan) ? <button type="button" aria-label={plan.title+' · Focus에 연결'} aria-pressed={selectedId===plan.id}
        disabled={!canStart} onClick={()=>onSelect(plan)}>{plan.title}</button> : <strong>{plan.title}</strong>} · <small className={"plan-kind " + plan.kind}>{planNames[plan.kind]}</small> · {plan.day ?? '날짜 없음'}
      {plan.start_time && ' ' + plan.start_time.slice(0, 5)}{plan.end_time && '–' + plan.end_time.slice(0, 5)}
      {' · '}{plan.outcome==='later'?'나중에 확인':plan.outcome==='skipped'?'수행하지 않음':plan.done?'완료':'예정'}
      <div className="record-filters">
        {canMeasure(plan) && <button type="button" disabled={!canStart} aria-pressed={selectedId===plan.id} onClick={()=>onSelect(plan)}>{selectedId===plan.id?'Focus 연결됨':'Focus 연결'}</button>}
        <button type="button" disabled={busy} onClick={() => edit(editing === plan.id ? '' : plan.id)}>편집</button>
        <button type="button" disabled={busy} onClick={() => {
          const id=plan.id, body=planBody(plan)
          void change('plans', 'PATCH', { ...body, start_time: body.start_time?.slice(0, 5) ?? null,
            end_time: body.end_time?.slice(0, 5) ?? null, done: !plan.done }, id)
        }}>{plan.done ? '다시 열기' : '완료 처리'}</button>
        {!plan.series_id && <button type="button" disabled={busy} onClick={() => {
          if (window.confirm('이 계획을 삭제할까요?')) void change('plans', 'DELETE', undefined, plan.id)
        }}>삭제</button>}
      </div>
      {plan.series_id && <form onSubmit={e=>{e.preventDefault();if(window.confirm('선택한 범위의 계획을 삭제할까요?'))void change('plans','PATCH',{...planBody(plan),scope:new FormData(e.currentTarget).get('scope'),removing:true},plan.id)}}><Scope/><button disabled={busy}>반복 삭제</button></form>}
      {plan.kind !== 'deadline' && plan.outcome!=='recorded' && <details><summary>실제 기록 연결</summary>
        <button disabled={recording} onClick={async()=>{
          if (!window.confirm('예정 정보를 실제 Block으로 기록할까요?')) return
          setRecordError('');setRecording(true)
          try {await onPerform(plan)} catch(e){setRecordError(e instanceof Error?e.message:'기록하지 못했어요.')} finally {setRecording(false)}
        }}>계획대로 수행</button>
        <button onClick={event => onRecord(event.currentTarget,plan)}>수정 후 기록</button>
        {(['skipped','later'] as const).map(outcome=><button key={outcome} disabled={busy} onClick={()=>void change('plans','PATCH',{...planBody(plan),done:outcome==='skipped',outcome},plan.id)}>{outcome==='skipped'?'수행하지 않음':'나중에 확인'}</button>)}
        <select aria-label="기존 실제 기록 선택" value="" onChange={event => {
          const block = blocks.find(item => item.id === event.target.value)
          if (block) onRecord(event.currentTarget,plan,block)
        }}><option value="">기존 Block 선택</option>{blocks.map(block => <option key={block.id} value={block.id}>{block.startDate} {block.startTime} · {block.activityName || block.place}</option>)}</select>
      </details>}
      {editing === plan.id && <PlanForm archives={archives} plan={plan} busy={busy} onSubmit={async body => {
        const saved = await change('plans', 'PATCH', body, plan.id)
        if (saved) edit('')
        return saved
      }} />}
    </li>)}</ul>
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
    if (resource === 'archives') onArchivesChanged() })
  const [readingYear,setReadingYear]=useState('')
  const [group, setGroup] = useState('all')
  const groupRows = groups.rows as { id: string; title: string }[]
  const selection=initialId, select=onSelect
  const mode = modes[page]
  const list = (archives.rows as Archive[]).filter(item => item.kind === mode.kind && (group === 'all' || (item.group_id ?? '') === group))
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
  if(page==='Travel')return <section className="surface feature-status"><h2>Travel</h2>
    {selection&&<button onClick={()=>select('')}>여행 목록</button>}
    {actions.error&&<p role="alert">{actions.error}</p>}
    {error?<p role="alert">{error} <button onClick={()=>{archives.reload();links.reload();notes.reload()}}>다시 불러오기</button></p>:
      loading&&!list.length?<p role="status">불러오는 중…</p>:selection&&!selected?<p>이 여행을 열 수 없어요.</p>:
      <TravelLibrary key={selection} trips={list} trip={selected} select={select} blocks={ordered} links={linked}
        notes={(notes.rows as Note[]).filter(n=>n.archive_id===selection)} plans={tripPlans} candidates={tripCandidates}
        token={token} change={actions.change} busy={actions.busy} linkForm={linkForm} onOpenBlock={onOpenBlock}
        onDeleted={()=>{select('');onLinksChanged();onLogbookDeleted()}}/>}
  </section>
  if(page==='Reading')return <section className="surface feature-status"><h2>Reading</h2>
    {selection&&<button onClick={()=>select('')}>책 목록</button>}
    {actions.error&&<p role="alert">{actions.error}</p>}
    {error?<p role="alert">{error} <button onClick={()=>{archives.reload();links.reload();notes.reload()}}>다시 불러오기</button></p>:
      loading&&!selected?<p role="status">불러오는 중…</p>:selection&&!selected?<p>이 책을 열 수 없어요.</p>:
      <ReadingLibrary key={selection} year={readingYear} setYear={setReadingYear} books={list} links={links.rows as Link[]} notes={notes.rows as Note[]} blocks={blocks}
        book={selected} select={select} change={actions.change} busy={actions.busy} linkForm={linkForm}
        onOpenBlock={onOpenBlock} onDeleted={()=>{select('');onLinksChanged();onLogbookDeleted()}}/>}
  </section>
  return <section className="surface feature-status">
    <h2>{page}</h2>
    {page==='Logbooks'&&!selected&&files.error&&<p role="alert">{files.error} <button onClick={files.reload}>다시 불러오기</button></p>}
    {actions.error && <p role="alert">{actions.error}</p>}
    {error && <p role="alert">{error} <button type="button" onClick={() => {
      archives.reload(); links.reload(); notes.reload(); groups.reload()
    }}>다시 불러오기</button></p>}
    {page==='Logbooks' && selection && <button onClick={()=>select('')}>Logbook 목록</button>}
    {loading && !(page === 'Logbooks' && selected) ? <p role="status">기록을 불러오는 중…</p> : !error && (page==='Logbooks' && selection ? panels||<p>이 Logbook을 열 수 없어요.</p> : <>
      {page === 'Logbooks' && <>
        <label>그룹 보기 <select value={group} onChange={event => setGroup(event.target.value)}>
          <option value="all">전체</option><option value="">독립 Logbook</option>
          {groupRows.map(item => <option value={item.id} key={item.id}>{item.title}</option>)}
        </select></label>
        <details><summary>그룹 만들기</summary><form className="compact-editor" onSubmit={event => submit(event, 'groups', {})}>
          <label>그룹 이름<input name="title" required maxLength={160} /></label><button disabled={actions.busy}>그룹 추가</button>
        </form></details>
      </>}
      <form className="compact-editor" onSubmit={event => submit(event, 'archives', {
        kind: mode.kind, ...(page === 'Logbooks' && group && group !== 'all' && { group_id: group }),
      })}>
        <label>{mode.title} 이름<input name="title" required maxLength={160} /></label>
        <button disabled={actions.busy}>추가</button>
      </form>
      {!list.length ? <p>{mode.title}을 추가하면 관련 활동과 글을 모아 볼 수 있어요.</p> : <ul className="plain-records">{list.map(book=>{
        const bookLinks=(links.rows as Link[]).filter(l=>l.archive_id===book.id)
        const ids=new Set(bookLinks.map(l=>l.block_id))
        return <LogbookCard attachmentCount={files.rows?.filter(file=>file.archive_id===book.id).length??null} key={book.id} book={book} links={bookLinks} blocks={blocks.filter(b=>ids.has(b.id))}
          notes={(notes.rows as Note[]).filter(n=>n.archive_id===book.id)} onOpen={()=>select(book.id)}/>
      })}</ul>}
    </>)}
  </section>
}
