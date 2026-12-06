import {PixelButton, PixelInput} from './PixelControls'
import {useEffect,useId,useRef,useState} from 'react'
import type {Block} from './block'
import type {Archive,Plan} from './workspaceApi'
import {categories} from './categories'
import {FocusIntervals} from './FocusIntervals'
import {duration,focusedTime} from './focusTime'
import {canMeasure,type FocusState,type FocusSession} from './useFocus'

type RecordFocus=(el:HTMLElement,s:FocusSession,block?:Block)=>void

function clockText(ms:number){
  const seconds=Math.floor(Math.max(0,ms)/1000)
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
}

function useFocusClock(current:FocusState['current']){
  const [now,setNow]=useState(Date.now)
  useEffect(()=>{
    if(!current)return
    const timer=setInterval(()=>setNow(Date.now()),500)
    return ()=>clearInterval(timer)
  },[current])
  return now
}

function FocusActions({focus}:{focus:FocusState}){
  const {current,command,busy}=focus
  if(!current)return null
  const running=current.marks.length%2===1
  return <>
    {!current.strict_mode && <PixelButton disabled={busy} onClick={()=>void command(running?'pause':'resume',current.id)}>{running?'일시정지':'재개'}</PixelButton>}
    <PixelButton variant="primary" disabled={busy} onClick={()=>void command('stop',current.id)}>측정 종료</PixelButton>
  </>
}

export function FocusMini({focus,onOpen}:{focus:FocusState;onOpen:()=>void}){
  const {current}=focus
  const now=useFocusClock(current)
  if(!current)return null
  const running=current.marks.length%2===1
  const elapsed=focusedTime(current.marks,now)
  return <section className="focus-mini" aria-label="Focus Mini" data-pixel-controls>
    <header>
      <button type="button" onClick={onOpen}>FOCUS</button>
      <span>{running?'측정 중':'일시정지'}</span>
    </header>
    <div className="focus-mini-body">
      <button className="focus-mini-title" type="button" onClick={onOpen} title={current.title}>{current.title}</button>
      <output className="focus-mini-clock" role="timer" aria-label="측정 경과 시간">{clockText(elapsed)}</output>
      {current.target_ms!==null && current.target_ms>0 && <div className="focus-mini-goal">
        <span>목표 {clockText(current.target_ms)}</span>
        <progress aria-label="목표 진행률" value={Math.min(elapsed,current.target_ms)} max={current.target_ms}/>
      </div>}
      {current.goal_notified && current.mode==='timer' && focus.continued!==current.id &&
        <PixelButton variant="text" onClick={()=>focus.continueTimer(current.id)}>계속 측정</PixelButton>}
      <div className="focus-mini-actions"><FocusActions focus={focus}/></div>
    </div>
  </section>
}

function FocusControls({focus}:{focus:FocusState}){
  const {current}=focus
  const now=useFocusClock(current)
  if(!current)return null
  const timerMode=current.mode==='timer'
  const running=current.marks.length%2===1
  const elapsed=focusedTime(current.marks,now)
  return <div className="focus-controls" aria-label="진행 중인 측정">
    <strong>{current.title}</strong>
    <div className="focus-display">
      <span>{timerMode?'타이머':'스톱워치'} · {current.strict_mode?'엄격':'일반'} · {running?'측정 중':'일시정지'}</span>
      <output className="focus-clock" role="timer" aria-label={timerMode && !current.goal_notified?'남은 시간':'측정 시간'}>{clockText(timerMode && current.target_ms && !current.goal_notified?current.target_ms-elapsed:elapsed)}</output>
    </div>
    <span>{running?'측정 중':'일시정지'} · 경과 {duration(Math.max(0,now-current.marks[0]))}</span>
    {current.marks.length>1 && <small>집중 {duration(elapsed)}</small>}
    {current.target_ms!==null && current.target_ms>0 && <div className="focus-panel-goal">
      <small>목표 {clockText(current.target_ms)}</small>
      <progress aria-label="Focus 목표 진행률" value={Math.min(elapsed,current.target_ms)} max={current.target_ms}/>
    </div>}
    {current.goal_notified && <span role="status">목표 도달 · {timerMode && focus.continued!==current.id?
      <button onClick={()=>focus.continueTimer(current.id)}>계속 측정</button>:'측정 유지'}</span>}
    <FocusActions focus={focus}/>
  </div>
}

type PlanSelection={
  selectedPlan?:Plan
  onSelectPlan:(plan?:Plan)=>void
  plans:Plan[]
  archives:Archive[]
  focus:FocusState
}

function FocusPlanDropdown({plans,selectedPlan,onSelectPlan,disabled}:Pick<PlanSelection,'plans'|'selectedPlan'|'onSelectPlan'> & {disabled:boolean}){
  const id=useId()
  const trigger=useRef<HTMLButtonElement>(null)
  const [open,setOpen]=useState(false)
  function choose(plan?:Plan){
    setOpen(false)
    trigger.current?.focus()
    onSelectPlan(plan)
  }
  return <div className="px-field focus-plan-field" onBlur={event=>{
    if(!event.currentTarget.contains(event.relatedTarget))setOpen(false)
  }} onKeyDown={event=>{
    if(event.key==='Escape' && open){event.stopPropagation();setOpen(false);trigger.current?.focus()}
  }}>
    <span className="px-field-label" id={id+'-label'}>Planner 일정</span>
    <PixelButton ref={trigger} icon="calendar" aria-expanded={open} aria-controls={id} aria-labelledby={id+'-label '+id+'-value'}
      disabled={disabled} onClick={()=>setOpen(value=>!value)}>
      <span id={id+'-value'}>{selectedPlan?.title ?? `일정 선택 (${plans.length}개)`}</span><span aria-hidden="true"> ▾</span>
    </PixelButton>
    {open && <div className="px-floating px-dropdown focus-plan-options" id={id} role="group" aria-labelledby={id+'-label'}>
      <PixelButton variant="text" aria-pressed={!selectedPlan} onClick={()=>choose()}>연결 안 함</PixelButton>
      {plans.map(plan=><PixelButton key={plan.id} variant="text" aria-pressed={plan.id===selectedPlan?.id} onClick={()=>choose(plan)}>
        <small>{plan.day} {plan.start_time?.slice(0,5)}</small> {plan.title}
      </PixelButton>)}
    </div>}
  </div>
}

function FocusSetup({selectedPlan,onSelectPlan,plans,archives,focus}:PlanSelection){
  const [customTitle,setTitle]=useState<string>()
  const [customBook,setBook]=useState<string>()
  const title=customTitle??(selectedPlan?.draft?.activityName || selectedPlan?.title || '')
  const book=customBook??selectedPlan?.draft?.archiveIds?.find(id=>archives.some(a=>a.id===id && a.kind==='collection'))??''
  const travelNames=[
    ...archives.filter(a=>a.kind==='travel' && selectedPlan?.draft?.archiveIds?.includes(a.id)).map(a=>a.title),
    ...(selectedPlan?.draft?.newArchives??[]).filter(a=>a.kind==='travel').map(a=>a.title),
  ]
  const category=categories.find(c=>c.id===selectedPlan?.draft?.category)
  const [mode,setMode]=useState<'stopwatch'|'timer'>('stopwatch'),[strict,setStrict]=useState(false)
  const end=selectedPlan?.end_time??selectedPlan?.draft?.endClock
  const clock=(s:string)=>Number(s.slice(0,2))*60+Number(s.slice(3,5))
  const planned=end && selectedPlan?.start_time?(selectedPlan.draft?.endOffset??0)*1440+clock(end)-clock(selectedPlan.start_time):0
  const [customMinutes,setMinutes]=useState<string>()
  const minutes=customMinutes??(planned>0?String(planned):mode==='timer'?'25':'')
  const target=minutes?Number(minutes)*60000:null
  const {command}=focus
  const eligiblePlans=plans.filter(canMeasure)
  return <form className="compact-editor" onSubmit={e=>{e.preventDefault();void command('start',crypto.randomUUID(),{title:title.trim(),strict,target,mode,plan:selectedPlan?.id??null,logbook:book||null})}}>
      {eligiblePlans.length>0 && <FocusPlanDropdown plans={eligiblePlans} selectedPlan={selectedPlan} onSelectPlan={onSelectPlan} disabled={!focus.canStart}/>}
      {category && <p>카테고리 · {category.label}</p>}
      {travelNames.length>0 && <p>여행 · {travelNames.join(', ')}</p>}
      <PixelInput label="활동명" required maxLength={160} value={title} onChange={e=>setTitle(e.target.value)}/>
      <label>Logbook<select value={book} onChange={e=>setBook(e.target.value)}><option value="">연결 안 함</option>{archives.filter(a=>a.kind==='collection').map(a=><option key={a.id} value={a.id}>{a.title}</option>)}</select></label>
      <label>방식<select value={mode} onChange={e=>setMode(e.target.value==='timer'?'timer':'stopwatch')}><option value="stopwatch">스톱워치</option><option value="timer">타이머</option></select></label>
      <label>목표 시간 (분)<input type="number" required={mode==='timer'} min="1" value={minutes} onChange={e=>setMinutes(e.target.value)}/></label>
      <label><input type="checkbox" checked={strict} onChange={e=>setStrict(e.target.checked)}/>엄격 모드</label>
      <PixelButton type="submit" variant="primary" disabled={!focus.canStart||!title.trim()}>{focus.busy?'시작 중…':'측정 시작'}</PixelButton>
    </form>
}

export function Focus({focus,blocks,plans,archives,onRecord,selectedPlan,onSelectPlan}:PlanSelection & {blocks:Block[];onRecord:RecordFocus}){
  const {current,sessions,ready}=focus
  return <section className="phase-panel focus-panel"><header className="phase-header"><h2>Focus</h2></header>
    {!current && <div className="focus-display"><span>측정 준비</span><output className="focus-clock" role="timer" aria-label="측정 준비">00:00:00</output></div>}
    {focus.error && <p role="alert">{focus.error} <button onClick={focus.refresh}>다시 확인</button></p>}
    {!ready ? !focus.error && <p role="status">측정 이력 불러오는 중…</p> : current ? <FocusControls focus={focus}/> : <FocusSetup key={selectedPlan?.id??'free'} focus={focus} plans={plans} archives={archives}
      selectedPlan={selectedPlan} onSelectPlan={onSelectPlan}/>}
    <details className="focus-history"><summary>측정 이력</summary>{ready && !sessions.some(s=>s.ended_ms!==null) && <p>종료한 측정이 없습니다.</p>}
    <ul>{sessions.filter(s=>s.ended_ms!==null).map(s=><li key={s.id}><strong>{s.title}</strong>
      <small> {s.strict_mode?'엄격':'일반'} · {s.mode==='timer'?'타이머':'스톱워치'}
        {s.plan_id && ' · '+(plans.find(p=>p.id===s.plan_id)?.title??'연결된 일정')}
        {s.logbook_id && ' · '+(archives.find(a=>a.id===s.logbook_id)?.title??'연결된 Logbook')}</small>
      <FocusIntervals marks={s.marks} end={s.ended_ms!}/>
      {s.recorded ? 'Block 기록 완료' : <><button onClick={e=>onRecord(e.currentTarget,s)}>새 Block 작성</button>
        <select aria-label="기존 Block 연결" value="" onChange={e=>{const b=blocks.find(b=>b.id===e.target.value);if(b)onRecord(e.currentTarget,s,b)}}><option value="">기존 Block 선택</option>{blocks.filter(b=>!b.sources?.some(source=>source.focusedMs!=null)).map(b=><option key={b.id} value={b.id}>{b.startDate} {b.startTime} {b.activityName||b.place}</option>)}</select></>}
    </li>)}</ul></details>
  </section>
}
