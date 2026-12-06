import {useEffect,useState} from 'react'
import type {Block} from './block'
import type {Archive,Plan} from './workspaceApi'
import {PlaceLabel} from './PlaceLabel'
import {categories} from './categories'
import {FocusIntervals} from './FocusIntervals'
import {duration,focusedTime} from './focusTime'
import {canMeasure,type FocusState,type FocusSession} from './useFocus'

type RecordFocus=(el:HTMLElement,s:FocusSession,block?:Block)=>void

function clockText(ms:number){
  const seconds=Math.floor(Math.max(0,ms)/1000)
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
}

export function FocusControls({focus,onRecord,editing,panel=false}:{panel?:boolean;focus:FocusState;onRecord:RecordFocus;editing:boolean}){
  const {current,command,busy}=focus
  const [now,setNow]=useState(Date.now)
  useEffect(()=>{
    if(!current)return
    const timer=setInterval(()=>setNow(Date.now()),500)
    return ()=>clearInterval(timer)
  },[current])
  const [dismissed,setDismissed]=useState('')
  if(!current){
    const last=focus.sessions[0]
    if(!last?.ended_ms || last.recorded || editing || last.id===dismissed)return null
    return <div className="focus-controls"><span>{last.title} · 측정 종료</span>
      <button onClick={e=>onRecord(e.currentTarget.closest('header')??e.currentTarget,last)}>Block 작성</button>
      <button onClick={()=>setDismissed(last.id)}>나중에</button></div>
  }
  const timerMode=current.mode==='timer'
  const running=current.marks.length%2===1
  const elapsed=focusedTime(current.marks,now)
  return <div className="focus-controls" aria-label="진행 중인 측정">
    <strong>{current.title}</strong>
    {panel && <output className="focus-clock" role="timer" aria-label={timerMode && !current.goal_notified?'남은 시간':'측정 시간'}>{clockText(timerMode && current.target_ms && !current.goal_notified?current.target_ms-elapsed:elapsed)}</output>}
    <span>{running?'측정 중':'일시정지'} · 경과 {duration(Math.max(0,now-current.marks[0]))}</span>
    {current.marks.length>1 && <small>집중 {duration(elapsed)}</small>}
    {current.target_ms!==null && <small>목표 {duration(current.target_ms)}</small>}
    {current.goal_notified && <span role={panel?undefined:"status"}>목표 도달 · {timerMode && focus.continued!==current.id?
      <button onClick={()=>focus.continueTimer(current.id)}>계속 측정</button>:'측정 유지'}</span>}
    {!current.strict_mode && <button disabled={busy} onClick={()=>void command(running?'pause':'resume',current.id)}>{running?'일시정지':'재개'}</button>}
    <button disabled={busy} onClick={()=>void command('stop',current.id)}>측정 종료</button>
  </div>
}

type PlanSelection={
  selectedPlan?:Plan
  onSelectPlan:(plan?:Plan)=>void
  plans:Plan[]
  archives:Archive[]
  focus:FocusState
}

function FocusSetup({selectedPlan,onSelectPlan,plans,archives,focus}:PlanSelection){
  const [customTitle,setTitle]=useState<string>()
  const [customBook,setBook]=useState<string>()
  const title=customTitle??selectedPlan?.title??''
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
  return <form className="compact-editor" onSubmit={e=>{e.preventDefault();void command('start',crypto.randomUUID(),{title:title.trim(),strict,target,mode,plan:selectedPlan?.id??null,logbook:book||null})}}>
      <label>Planner 일정<select value={selectedPlan?.id??''} onChange={e=>onSelectPlan(plans.find(p=>p.id===e.target.value))}>
        <option value="">연결 안 함</option>{plans.filter(canMeasure).map(p=><option key={p.id} value={p.id}>{p.day} {p.title}</option>)}
      </select></label>
      {category && <p>카테고리 · {category.label}</p>}
      {(selectedPlan?.draft?.place || selectedPlan?.draft?.placeId) && <p>장소 · <PlaceLabel id={selectedPlan.draft.placeId} alias={selectedPlan.draft.place}/></p>}
      {travelNames.length>0 && <p>여행 · {travelNames.join(', ')}</p>}
      <label>활동명<input required maxLength={160} value={title} onChange={e=>setTitle(e.target.value)}/></label>
      <label>Logbook<select value={book} onChange={e=>setBook(e.target.value)}><option value="">연결 안 함</option>{archives.filter(a=>a.kind==='collection').map(a=><option key={a.id} value={a.id}>{a.title}</option>)}</select></label>
      <label>방식<select value={mode} onChange={e=>setMode(e.target.value==='timer'?'timer':'stopwatch')}><option value="stopwatch">스톱워치</option><option value="timer">타이머</option></select></label>
      <label>목표 시간 (분)<input type="number" required={mode==='timer'} min="1" value={minutes} onChange={e=>setMinutes(e.target.value)}/></label>
      <label><input type="checkbox" checked={strict} onChange={e=>setStrict(e.target.checked)}/>엄격 모드</label>
      <button disabled={!focus.canStart||!title.trim()}>{focus.busy?'시작 중…':'측정 시작'}</button>
    </form>
}

export function Focus({editing,focus,blocks,plans,archives,onRecord,selectedPlan,onSelectPlan}:PlanSelection & {editing:boolean;blocks:Block[];onRecord:RecordFocus}){
  const {current,sessions,ready}=focus
  return <section className="surface feature-status"><h2>Focus</h2>
    {!current && <output className="focus-clock" role="timer" aria-label="측정 준비">00:00:00</output>}
    {focus.error && <p role="alert">{focus.error} <button onClick={focus.refresh}>다시 확인</button></p>}
    {!ready ? !focus.error && <p role="status">측정 이력 불러오는 중…</p> : current ? <><p>{current.title} · {current.strict_mode?'엄격':'일반'} {current.mode==='timer'?'타이머':'스톱워치'}</p><FocusControls panel focus={focus} onRecord={onRecord} editing={editing}/></> : <FocusSetup key={selectedPlan?.id??'free'} focus={focus} plans={plans} archives={archives}
      selectedPlan={selectedPlan} onSelectPlan={onSelectPlan}/>}
    <details><summary>측정 이력</summary>{ready && !sessions.some(s=>s.ended_ms!==null) && <p>종료한 측정이 없습니다.</p>}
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
