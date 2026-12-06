import {ClockInput} from './ClockInput'
import {isClockValue} from './block'
import {TravelConnection} from './TravelConnection'
import { PixelKeycapFace } from './PixelKeycapFace'
import { CategoryKeycapGrid } from './CategoryKeycap'
import { PixelButton, PixelModuleButton, PixelNotice } from './PixelControls'
import PlanRepeatFields from './PlanRepeatFields'
import {readRepeat,type PlanOptions} from './planRepeat'
import {changesSchedule,type PlanScope} from './planBlock'
import type {Plan} from './workspaceApi'
import type {TimelineDraft} from './timelineDraft'
import {matchingRoute,routeLink,detached} from './placeIntervals'
import {TravelRoute} from './TravelRoute'
import {adjacentPlace,combinedMemo,endpoints,isExercise,isTravelBlock,transportModes,legacyNotes,memoFlag,type Endpoint} from './blockDetails'
import {PlaceLabel} from './PlaceLabel'
import {FocusIntervals} from './FocusIntervals'
import { PlaceEntry } from './PlaceEntry'
import { PeopleEntry } from './PeopleEntry'
import { BlockEntryRow } from './BlockEntryRow'
import {recentRecords,mealSuggestions} from './recordSuggestions'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import './BlockCreateForm.css'

import {seoulDateTime} from './blockApi'
import type { Archive } from './workspaceApi'
import { categories } from './categories'
import type { Block, BlockInput, TimeAccuracy } from './block'
import type { FormEvent } from 'react'

const detailFields: Record<string,string[]> = {
  독서:['읽은 범위'],
}
const archiveKinds: Record<string,Archive['kind']> = {독서:'reading', Logbook:'collection', 여행:'travel'}
const opensLogbook=(category:BlockInput['category'])=>category==='learning' || category==='work'
const moduleIcons: Record<string,string> = {'메뉴·지출':'meal','교통비':'move',Logbook:'journal',독서:'learning',여행:'move'}
const names = (value: string) => value.split(',').map(name => name.trim()).filter(Boolean)
const modules = ['Logbook','독서','여행']
export default function BlockCreateForm({ pixelDay, entry, plan,onConvert,onDraft, measuredTime, allowPlan, seed, initialTitle, archives, history, onAddBlock, initialDate = '', initialTime = '', block, onDelete }: {
  pixelDay?: boolean
  entry?:'activity'|'travel'|'deadline'
  plan?:Plan
  onConvert?:(input:BlockInput)=>Promise<void>
  onDraft?: (draft:TimelineDraft)=>void
  measuredTime?: boolean
  allowPlan?: boolean
  seed?: Partial<BlockInput>
  onAddBlock: (input: BlockInput, planned?:boolean,scope?:PlanScope,options?:PlanOptions) => Promise<void>
  initialTitle?: string
  archives: Archive[]
  history: Block[]
  initialDate?: string
  initialTime?: string
  block?: Block
  onDelete?: (scope?:PlanScope) => Promise<void>
}) {
  const initial=block ?? seed
  const [mode,setMode]=useState<boolean|null>(entry==='deadline'?true:null)
  const [activityName, setActivityName] = useState(initial?.activityName ?? initialTitle ?? '')
  const [startDate, setStartDate] = useState(initial?.startDate ?? initialDate)
  const [startTime, setStartTime] = useState(initial?.startTime ?? initialTime)
  const [startAccuracy, setStartAccuracy] = useState<TimeAccuracy>(initial?.startAccuracy ?? 'exact')
  const defaultEnd=(day:string,time:string)=>{
    const ms=Date.parse(day+'T'+time+'+09:00')
    return Number.isFinite(ms)?seoulDateTime(new Date(ms+3600000)):{date:day,time:''}
  }
  const manualEnd=useRef(!!block || !!initial?.endTime)
  const [endDate, setEndDate] = useState(initial?.endDate ?? defaultEnd(startDate,startTime).date)
  const [separateEndDate, setSeparateEndDate] = useState(false)
  const [endTime, setEndTime] = useState(initial?.endTime ?? defaultEnd(startDate,startTime).time)
  const [endAccuracy, setEndAccuracy] = useState<TimeAccuracy>(initial?.endAccuracy ?? 'exact')
  const [place, setPlace] = useState(initial?.place ?? '')
  const [placeId,setPlaceId]=useState(initial?.placeId ?? null)
  const [category, setCategory] = useState(()=>{
    const previous=initial?.details?.['일반 활동 카테고리']
    return previous===undefined ? initial?.category??null : categories.find(item=>item.id===previous)?.id??null
  })
  const [creationKey] = useState(() => (measuredTime && seed?.context?.creationKey) || crypto.randomUUID())
  const type=initial?.details?.['일반 활동 유형'] || initial?.activityType || null
  const [exercise,setExercise]=useState<boolean|null>(null)
  const [sleepKind,setSleepKind]=useState(initial?.details?.['수면·휴식 구분']??'')
  const [travel,setTravel]=useState(entry==='travel' || !!isTravelBlock(initial))
  const [touched,setTouched]=useState<Partial<Record<Endpoint,boolean>>>({})
  const [details, setDetails] = useState(initial?.details ?? {})
  function endpoint(side:Endpoint){
    const name=details[side]??'', id=details[side+' ID']??''
    const candidate=adjacentPlace(history,block?.id,startDate+'T'+startTime,endDate+'T'+endTime,side)
    if(!name && !id && !touched[side] && !block && candidate)return {...candidate,candidate:undefined}
    return {name,id,candidate:!name&&!id?candidate:undefined}
  }
  function setEndpoint(side:Endpoint,name:string,id:string|null){
    setTouched(prev=>({...prev,[side]:true}))
    setDetails(prev=>({...prev,[side]:name,[side+' ID']:id??''}))
  }
  const storedMode=details['이동 수단']??''
  const modeOption=transportModes.includes(storedMode)||!storedMode?storedMode:'기타'
  const [selected, setSelected] = useState(initial?.archiveIds ?? [])
  const [titles, setTitles] = useState<Record<string,string>>(()=>Object.fromEntries((seed?.context?.create??[]).map(a=>[a.kind,a.title])))
  const [people, setPeople] = useState(initial?.people?.join(', ') ?? '')
  const [personDraft, setPersonDraft] = useState('')
  const [menus, setMenus] = useState(initial?.menus?.join(', ') ?? '')
  const recent=useMemo(()=>recentRecords(history),[history])
  const suggested=useMemo(()=>mealSuggestions(recent,placeId,place,menus),[recent,placeId,place,menus])
  const [amount, setAmount] = useState(initial?.amountKrw?.toString() ?? '')
  const [memo, setMemo] = useState(combinedMemo(initial?.memo,initial?.details) ?? '')
  const [scope,setScope]=useState<PlanScope>('one')
  const [expenseOpen,setExpenseOpen]=useState(!!initial?.menus?.length || initial?.amountKrw!=null)
  const [opened,setOpened] = useState<string[]>(()=>{
    const initialModules = opensLogbook(category) && !travel ? ['Logbook'] : []
    if (travel || archives.some(item => item.kind==='travel' && item.departure_date && item.end_date
      && item.departure_date <= endDate && item.end_date >= startDate)) initialModules.push('여행')
    return initialModules
  })
  function chooseArchive(id:string,checked:boolean){
    setSelected(ids=>checked?[...new Set([...ids,id])]:ids.filter(value=>value!==id))
    if(archives.some(a=>a.id===id && a.kind==='travel'))setDetails(current=>{
      const next={...current,'여행 연결 선택':'직접'} as Record<string,string>
      delete next['자동 연결 여행']
      return next
    })
  }
  function selectCategory(next:BlockInput['category']){
    setCategory(next)
    if(opensLogbook(next))setOpened(current=>current.includes('Logbook')?current:[...current,'Logbook'])
  }
  const now=seoulDateTime(new Date())
  const planned=!!plan || allowPlan && (mode ?? (startDate+'T'+startTime > now.date+'T'+now.time))
  const [schedule,setSchedule]=useState(entry!=='deadline' && plan?.kind!=='deadline')
  const [deadline,setDeadline]=useState(entry==='deadline' || plan?.kind==='deadline')
  const dueDateEdited=useRef(false)
  const [dueDay,setDueDay]=useState(plan?.kind==='deadline'?block?.startDate??plan.day??initialDate:startDate)
  const [dueTime,setDueTime]=useState(plan?.kind==='deadline'?block?.startTime??plan.start_time?.slice(0,5)??'':entry==='deadline'?startTime:'')
  const [allDayChoice,setAllDay]=useState(plan?.draft?.allDay===true)
  const allDay=!!planned && schedule && allDayChoice
  const deadlineOnly=planned && !schedule
  const due=deadline && dueDay && (!dueTime || isClockValue(dueTime)) ? {day:dueDay,time:dueTime||null} : undefined
  const [routeChoice,setRouteChoice]=useState<string|undefined>(initial?.details?.[routeLink])
  const routeCandidate=!travel && !planned && !place.trim() && !placeId
    ? matchingRoute(history.filter(isTravelBlock),{startDate,startTime,endDate,endTime},block?.id) : undefined
  const linkedRoute=routeCandidate && (routeChoice===routeCandidate.id || (!block && !routeChoice)) ? routeCandidate : undefined
  const candidateText = [activityName, place, memo, ...Object.values(details)].join(' ').toLocaleLowerCase()
  const visibleModules=travel?['여행']:modules
  const candidates = archives.filter(item => (!travel || item.kind==='travel') && !selected.includes(item.id) && candidateText.includes(item.title.toLocaleLowerCase()))
  const [confirmDelete, setConfirmDelete] = useState(false)

  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const [saving, setSaving] = useState(false)
  const submitting = useRef(false)

  function formInput(): BlockInput {
    const existingAmount = block?.amountKrw
    const amountKrw = typeof existingAmount === 'string' && amount === existingAmount
      ? existingAmount : amount === '' ? null : Number(amount)
    const savedDetails={...details}
    if(!travel && !planned && (linkedRoute || routeChoice))savedDetails[routeLink]=linkedRoute?.id ?? routeChoice!

    if(category==='self-care' && exercise!==null)savedDetails['운동 여부']=exercise?'운동':'아님'
    if(category==='sleep-rest' && sleepKind!==initial?.details?.['수면·휴식 구분']){
      if(sleepKind)savedDetails['수면·휴식 구분']=sleepKind
      else delete savedDetails['수면·휴식 구분']
    }
    if(legacyNotes.some(key=>details[key]))savedDetails[memoFlag]='1'
    if(travel){
      savedDetails['일반 활동 카테고리']=category??''
      if(type && type!=='이동')savedDetails['일반 활동 유형']=type
      delete savedDetails['이동 선택']
      if(modeOption==='기타' && storedMode!=='기타'){
        savedDetails['이동 수단 기타']=storedMode
        savedDetails['이동 수단']='기타'
      }
      for(const side of endpoints){
        const value=endpoint(side)
        savedDetails[side]=value.name
        savedDetails[side+' ID']=value.id
      }
    }else if(isTravelBlock({details:savedDetails}) || isTravelBlock(initial)){
      savedDetails['이동 선택']='해제'
    }
    if(!travel){
      delete savedDetails['일반 활동 카테고리']
      delete savedDetails['일반 활동 유형']
    }
    return {
      placeId, place, activityName:travel&&!activityName.trim()?'이동':activityName, startDate, startTime, startAccuracy, endDate, endTime, endAccuracy,
      context: { creationKey, type: travel?'이동':type==='이동'?null:type, details:savedDetails,
        add: selected.filter(id => !block?.archiveIds?.includes(id)),
        remove: (block?.archiveIds ?? []).filter(id => !selected.includes(id)),
        create: Object.entries(titles).filter(([,title]) => title.trim()).map(([kind,title]) => ({kind,title:title.trim()})),
      },
      category:travel?'daily':category, amountKrw, memo: block && memo === (block.memo ?? '') ? block.memo : memo.trim() ? memo : null,
      people: block && !personDraft.trim() && people === (block.people?.join(', ') ?? '') ? block.people
        : names(personDraft.trim() ? [people, personDraft].filter(Boolean).join(', ') : people),
      menus: block && menus === (block.menus?.join(', ') ?? '') ? block.menus : names(menus),
    }
  }

  const scopeChanged=plan?.kind==='deadline' ? activityName!==plan.title || place!==(plan.draft?.place??'') || placeId!==(plan.draft?.placeId??null) || dueDay!==plan.day || (dueTime||null)!==(plan.start_time?.slice(0,5)??null) : plan && (allDay!==!!plan.draft?.allDay || changesSchedule(plan,formInput()))
  useLayoutEffect(()=>{
    if(!onDraft || !deadlineOnly && (!startDate || !endDate || startDate>endDate || !allDay && (!isClockValue(startTime) || !isClockValue(endTime) || startDate+'T'+startTime>endDate+'T'+endTime)))return
    const input=formInput()
    onDraft({allDay,schedule:!deadlineOnly,deadline:planned?due:undefined,editing:!!block,planned:!!planned,block:{...input,id:block?.id??creationKey,
      activityType:input.context?.type,details:input.context?.details}})
  })

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting.current || confirmDelete) return
    setMessage('')
    if(deadlineOnly && !deadline){setError('수행 일정 또는 마감을 선택하세요.');return}
    if(planned && deadline && (!dueDay || !activityName.trim() && !schedule)){
      setError('마감 제목과 마감일을 입력하세요.');return
    }
    const submittedDates=new FormData(event.currentTarget)
    const periodStart=allDay?String(submittedDates.get('startDate')??''):startDate
    const periodEnd=allDay?String(submittedDates.get('endDate')??''):endDate
    const submittedDue=due && {day:String(submittedDates.get('deadlineDate')||due.day),time:String(submittedDates.get('deadlineTime')||'')||null}
    let rule
    try {if(planned)rule=readRepeat(event.currentTarget)} catch(err){setError((err as Error).message);return}
    if(rule?.until && rule.until<(deadlineOnly?dueDay:periodStart)){setError('반복 종료일을 첫 회차 이후로 설정하세요.');return}
    if (!deadlineOnly && !travel && !placeId && !place.trim() && !activityName.trim()) {
      setError('장소 또는 활동을 하나 이상 입력하세요.')
      return
    }
    if(allDay && (!periodStart || !periodEnd || periodStart>periodEnd)){setError('시작일과 종료일을 순서대로 입력하세요.');return}
    if (!deadlineOnly && !allDay && !(plan && !plan.draft?.allDay && !startTime && !endTime) && (!startDate || !startTime || !endDate || !endTime)) {
      setError('시작·종료 날짜와 시간을 모두 입력하세요.')
      return
    }
    if (!deadlineOnly && !allDay && `${endDate}T${endTime}` < `${startDate}T${startTime}`) {
      setError('종료 날짜·시간이 시작보다 이릅니다. 입력값을 확인하세요.')
      return
    }
    const input=formInput()
    if(allDay){input.startDate=periodStart;input.endDate=periodEnd}
    const amountKrw=input.amountKrw
    if (typeof amountKrw === 'number' && (!/^\d+$/.test(amount) || !Number.isSafeInteger(amountKrw))) {
      setError('금액은 0 이상의 정수로 입력하세요.')
      return
    }
    submitting.current = true
    setSaving(true)
    setError('')
    try {
      const submitter=(event.nativeEvent as SubmitEvent).submitter
      if(onConvert && submitter instanceof HTMLButtonElement && submitter.value==='convert'){
        if(!startTime || !endTime){setError('실제 시작·종료 시각을 입력하세요.');return}
        if(!window.confirm('현재 입력한 내용을 실제 Block으로 기록할까요?'))return
        await onConvert(input)
      }else await onAddBlock(input,planned,scopeChanged?scope:'one',planned?{schedule,allDay,deadline:submittedDue,rule}:undefined)
      setMessage('Block을 저장했습니다.')
    } catch (error) {
      setError(`저장 결과를 확인하지 못했습니다. ${error instanceof Error ? error.message : ''} 다시 저장하기 전에 Timeline을 확인하세요.`)
    } finally {
      submitting.current = false
      setSaving(false)
    }
  }

  async function remove() {
    if (!onDelete || submitting.current) return
    submitting.current = true
    setSaving(true)
    setError('')
    try {
      await onDelete(scope)
    } catch (error) {
      setError(error instanceof Error ? error.message : '삭제 결과를 확인할 수 없습니다.')
    } finally {
      submitting.current = false
      setSaving(false)
    }
  }

  const recordSources = <>
    {block?.details?.['Quick 원문'] && <details><summary>기존 입력 원문</summary>
        <p style={{whiteSpace:'pre-wrap'}}>{block.details['Quick 원문']}</p>
      </details>}
      {block?.sources?.map((source,index) => source.marks && source.endedMs ? <FocusIntervals key={index} marks={source.marks} end={source.endedMs}/> : <p key={index}>{source.focusedMs ? `집중 측정 · ${Math.floor(source.focusedMs/1000)}초`
        : `연결 당시 계획 · ${source.planTitle} · ${source.plannedDay ?? ''} ${source.plannedStart?.slice(0,5) ?? ''}–${source.plannedEnd?.slice(0,5) ?? ''}`}</p>)}
  </>
  const peopleOptions = recent.flatMap(record => record.people ?? [])
  const personField = pixelDay
    ? <PeopleEntry names={names(people)} options={peopleOptions} onChange={items => setPeople(items.join(', '))} onDraft={setPersonDraft}/>
    : <BlockEntryRow label="사람" value={people} change={setPeople} multiple options={peopleOptions}/>
  const showEndDate = !pixelDay || allDay || separateEndDate || startDate !== endDate
  const expenseLabel = travel ? '교통비' : '메뉴·지출'
  const expenseToggle = () => setExpenseOpen(value => !value)
  const memoField = <label>메모<textarea value={memo} onChange={e=>setMemo(e.target.value)}/></label>

  return (
    <section className="block-create" aria-labelledby="block-create-title">
      <header className={pixelDay ? "pixel-form-accessible" : "block-create__header"}>
        <h2 id="block-create-title">{plan?'예정 Block 수정':block ? 'Block 수정' : 'Block 만들기'}</h2>
        <p id="block-form-help">
          {travel?'출발지, 도착지와 이동 시간을 기록하세요.':'장소, 활동, 시간을 기록하세요.'}
        </p>
      </header>

      {!pixelDay && recordSources}
      <form
        className="block-form" data-compact-input={pixelDay || undefined}
        aria-labelledby="block-create-title"
        aria-describedby="block-form-help"
        onKeyDown={e=>{
          if(e.key!=='Enter' || e.nativeEvent.isComposing || e.nativeEvent.keyCode===229)return
          if(e.ctrlKey || e.metaKey){e.preventDefault();e.currentTarget.requestSubmit();return}
          if(!(e.target instanceof HTMLInputElement))return
          e.preventDefault()
          const fields=Array.from(e.currentTarget.querySelectorAll<HTMLElement>('input:not(:disabled),textarea,button:not(:disabled):not([tabindex="-1"])'))
          fields[fields.indexOf(e.target)+1]?.focus()
        }}
        onSubmit={handleSubmit}
      >
        <div className="block-form-body">
        {pixelDay && recordSources}
        {!deadlineOnly && <fieldset className={pixelDay ? 'block-kind-picker' : 'module-picker'}>
          <legend className={pixelDay ? 'pixel-form-accessible' : undefined}>활동 유형</legend>
          {['일반 활동','이동'].map(label=><label key={label} className={pixelDay ? 'block-kind-keycap pixel-keycap-base' : undefined}>
            <input type="radio" name="block-kind" checked={travel===(label==='이동')} onChange={()=>setTravel(label==='이동')}/>
            {pixelDay ? <PixelKeycapFace>{label}</PixelKeycapFace> : label}
          </label>)}
        </fieldset>}
        {allowPlan && <fieldset className={pixelDay ? 'record-mode-picker' : undefined}>
          <legend>{pixelDay ? '기록 상태' : '기록 구분'}</legend>
          {[false,true].map(v=><label key={String(v)} data-plan-mode={pixelDay ? v : undefined}>
            <input type="radio" name={pixelDay ? 'block-record-mode' : undefined} checked={!!planned===v} onChange={()=>setMode(v)}/>
            {pixelDay && <span className="record-mode-indicator" aria-hidden="true">✓</span>}
            {v?'예정':'실제'}
          </label>)}
        </fieldset>}
        {planned && <>
          {!plan && <fieldset><legend>계획에 포함</legend>
            <label><input type="checkbox" checked={schedule} onChange={e=>setSchedule(e.target.checked)}/>수행 일정</label>
            <label><input type="checkbox" checked={deadline} onChange={e=>setDeadline(e.target.checked)}/>마감</label></fieldset>}
          {deadline && <fieldset><legend>마감</legend>
            <label>마감일<input type="date" name="deadlineDate" required value={dueDay} onInput={e=>{dueDateEdited.current=true;setDueDay(e.currentTarget.value)}}/></label>
            <label>마감 시각<ClockInput name="deadlineTime" value={dueTime}
              onInput={event=>setDueTime(event.currentTarget.value)}/></label></fieldset>}
          {!plan && <PlanRepeatFields/>}
        </>}
        {deadlineOnly && <label>마감 제목<input maxLength={160} value={activityName} onChange={e=>setActivityName(e.target.value)}/></label>}
        {deadlineOnly && <details><summary>마감 추가 정보</summary>
          <PlaceEntry pixel={pixelDay} value={place} placeId={placeId} history={recent} change={(name,id)=>{setPlace(name);setPlaceId(id)}}/>
          {personField}
          <BlockEntryRow label="메뉴" value={menus} change={setMenus} multiple options={suggested.menus}/>
          <BlockEntryRow label="가격 (원)" value={amount} change={setAmount} numeric options={suggested.prices}/>
        </details>}
        {!deadlineOnly && <>{travel ? endpoints.map(side=>{
          const value=endpoint(side)
          return <div key={side}><PlaceEntry pixel={pixelDay} label={side} value={value.name} placeId={value.id} history={recent}
            change={(name,id)=>setEndpoint(side,name,id)}/>
            {value.candidate && <button type="button" onMouseDown={e=>e.preventDefault()} onClick={()=>setEndpoint(side,value.candidate!.name,value.candidate!.id)}>
              {side} 후보 적용 · <PlaceLabel id={value.candidate.id} alias={value.candidate.name}/></button>}</div>
        }) : linkedRoute ? <div>장소 · 이동 중 · <TravelRoute block={linkedRoute}/> <button type="button" onClick={()=>setRouteChoice(detached)}>연결 해제 · 장소 직접 입력</button></div> : <><PlaceEntry pixel={pixelDay} value={place} placeId={placeId} history={recent} change={(name,id)=>{setPlace(name);setPlaceId(id);setRouteChoice(detached)}}/>
          {routeCandidate && <button type="button" onClick={()=>setRouteChoice(routeCandidate.id)}>이동 중으로 연결 · <TravelRoute block={routeCandidate}/></button>}</>}
          {travel && <><label>이동 수단<select value={modeOption} onChange={e=>setDetails(prev=>({...prev,'이동 수단':e.target.value,'이동 수단 기타':''}))}>
            <option value="">미입력</option>{transportModes.map(method=><option key={method}>{method}</option>)}</select></label>
            {modeOption==='기타' && <label>기타 이동 수단<input value={details['이동 수단 기타']??(storedMode==='기타'?'':storedMode)}
              onChange={e=>setDetails(prev=>({...prev,'이동 수단':'기타','이동 수단 기타':e.target.value}))}/></label>}</>}
        {!travel && <BlockEntryRow label="활동" value={activityName} change={setActivityName} options={recent.map(b=>b.activityName).filter(Boolean)}/>}
        {personField}
        <fieldset disabled={measuredTime} className="compact-time" aria-describedby={allDay || measuredTime ? "time-help" : undefined}>
          <legend>시간</legend>
          {planned && schedule && <label><input type="checkbox" checked={allDay} onChange={e=>{
            setMode(true);setAllDay(e.target.checked)
            if(e.target.checked && !manualEnd.current)setEndDate(startDate)
          }}/>종일</label>}
          {(allDay || measuredTime) && <p id="time-help" className="block-form__hint">
            {allDay?'종료일을 포함해 표시합니다.':'측정한 시작·종료 시각을 사용합니다.'}
          </p>}
          <div className="compact-time__row" role="group" aria-label="시작">
            <span className="compact-time__label">시작</span>
            <input
              aria-label="시작 날짜"
              name="startDate"
              type="date"
              value={startDate}
              onInput={(event) => {const day=event.currentTarget.value;setStartDate(day);if(!plan && !dueDateEdited.current)setDueDay(day);if(!manualEnd.current){const end=defaultEnd(day,startTime);setEndDate(allDay?day:end.date);setEndTime(end.time)}else if(!showEndDate){setEndDate(day)}}}
            />
            {!allDay && <><ClockInput
              aria-label="시작 시간"
              name="startTime"
              value={startTime}
              onInput={(event) => {const time=event.currentTarget.value;setStartTime(time); if(!manualEnd.current && isClockValue(time)){const end=defaultEnd(startDate,time);setEndDate(end.date);setEndTime(end.time)}}}
            />
            <label className="compact-time__estimated">
              <input
                type="checkbox"
                aria-label="시작 추정 시간"
                name="startEstimated"
                checked={startAccuracy === 'estimated'}
                onChange={(event) => setStartAccuracy(event.target.checked ? 'estimated' : 'exact')}
              />
              추정
            </label></>}
          </div>
          <div className="compact-time__row" role="group" aria-label="종료">
            <span className="compact-time__label">종료</span>
            {showEndDate ? <input
              aria-label="종료 날짜"
              name="endDate"
              type="date"
              value={endDate}
              onInput={(event) => {manualEnd.current=true;setEndDate(event.currentTarget.value)}}
            /> : <button className="end-date-trigger" type="button" onClick={()=>setSeparateEndDate(true)}>종료일 지정</button>}
            {!allDay && <><ClockInput
              aria-label="종료 시간"
              name="endTime"
              value={endTime}
              onInput={(event) => {manualEnd.current=true;setEndTime(event.currentTarget.value)}}
            />
            <label className="compact-time__estimated">
              <input
                type="checkbox"
                aria-label="종료 추정 시간"
                name="endEstimated"
                checked={endAccuracy === 'estimated'}
                onChange={(event) => setEndAccuracy(event.target.checked ? 'estimated' : 'exact')}
              />
              추정
            </label></>}
          </div>
        </fieldset>

        {!travel && <fieldset className="category-picker"><legend>카테고리</legend>
          <CategoryKeycapGrid selected={category} onChange={selectCategory} pixel={!!pixelDay} />
        </fieldset>}
        {!travel && category==='self-care' && <label><input type="checkbox" checked={exercise??isExercise(initial)}
          onChange={e=>setExercise(e.target.checked)}/> 운동</label>}
        {!travel && category==='sleep-rest' && <label>수면·휴식 구분 <select value={sleepKind} onChange={e=>setSleepKind(e.target.value)}>
          <option value="">미선택</option>{['야간 수면','낮잠','휴식'].map(kind=><option key={kind}>{kind}</option>)}
        </select></label>}
        </>}
        {!pixelDay && memoField}
        {!deadlineOnly && <>
        <div className="module-picker" data-module-grid={pixelDay || undefined} role="group" aria-label="추가 정보">
          {pixelDay ? <PixelModuleButton expanded={expenseOpen} icon={moduleIcons[expenseLabel]} onClick={expenseToggle}>{expenseLabel}</PixelModuleButton> :
            <button type="button" aria-expanded={expenseOpen} onClick={expenseToggle}>{expenseOpen?'−':'+'} {expenseLabel}</button>}
          {visibleModules.map(name => {
          const expanded = opened.includes(name)
          const toggle = () => setOpened(current => current.includes(name) ? current.filter(n => n !== name) : [...current, name])
          return pixelDay ? <PixelModuleButton key={name} expanded={expanded} icon={moduleIcons[name]} onClick={toggle}>{name}</PixelModuleButton> :
            <button key={name} type="button" aria-expanded={expanded} onClick={toggle}>{expanded ? '−' : '+'} {name}</button>
        })}</div>
        {expenseOpen && <fieldset className="module-fields"><legend>{expenseLabel}</legend>
          {!travel && <BlockEntryRow label="메뉴" value={menus} change={setMenus} multiple options={suggested.menus}/>}
          <BlockEntryRow label={travel?'교통비 (원)':'가격 (원)'} value={amount} change={setAmount} numeric options={suggested.prices}/>
        </fieldset>}
        {opened.filter(name=>visibleModules.includes(name)).map(name=><fieldset className="module-fields" key={name}><legend>{name}</legend>
          {detailFields[name]?.map(field=><label key={field}>{field}<input value={details[field]??''} onChange={e=>setDetails({...details,[field]:e.target.value})}/></label>)}
          {name==='독서'&&<label><input type="checkbox" checked={details['독서 여부']?details['독서 여부']==='독서':type==='독서'||!!details['읽은 범위']?.trim()}
            onChange={e=>setDetails({...details,'독서 여부':e.target.checked?'독서':'관련 활동'})}/>실제 독서 활동</label>}
          {name==='여행' && <TravelConnection archives={archives} ids={selected} start={startDate} end={endDate}
            auto={!block && details['여행 연결 선택']!=='직접' && !titles.travel?.trim()} change={chooseArchive}/>}
          {archiveKinds[name] && <>{archives.filter(a=>a.kind===archiveKinds[name]).map(a=><label key={a.id}>
            <input type="checkbox" checked={selected.includes(a.id)} onChange={e=>chooseArchive(a.id,e.target.checked)}/>{a.title}</label>)}
            <label>새 {name==='독서'?'책':name} 이름<input maxLength={160} value={titles[archiveKinds[name]]??''} onChange={e=>setTitles({...titles,[archiveKinds[name]]:e.target.value})}/></label></>}
        </fieldset>)}
        {candidates.slice(0,5).map(a=><button type="button" key={a.id} onClick={()=>chooseArchive(a.id,true)}>{a.title} 연결</button>)}
        </>}
        {plan?.series_id && (confirmDelete || scopeChanged) && <label>적용 범위<select value={scope}
          onChange={e=>setScope(e.target.value as PlanScope)}><option value="one">이 회차</option><option value="future">이후 회차 포함</option><option value="all">전체 회차</option></select></label>}
        {pixelDay && memoField}
        {error && !pixelDay && <p role="alert" className="block-form__error">{error}</p>}
        </div>
        <footer className="block-form-actions">
        {error && pixelDay && <PixelNotice kind="error">{error}</PixelNotice>}
        {pixelDay ? <PixelButton variant="primary" icon="save" type="submit" disabled={saving || confirmDelete}>
          {saving ? '처리 중…' : block ? '수정 저장' : 'Block 추가'}
        </PixelButton> : <button className="block-form__add" type="submit" disabled={saving || confirmDelete}>
          {saving ? '처리 중…' : block ? '수정 저장' : '+ Block 추가'}
        </button>}
        {onConvert && !allDay && <button type="submit" value="convert" disabled={saving||confirmDelete}>실제 Block으로 기록</button>}
        {onDelete && (confirmDelete ? (
          <div>
            <p>이 Block을 삭제할까요? 이어지는 날짜에서도 삭제돼요.</p>
            <button type="button" disabled={saving} onClick={() => void remove()}>삭제 확인</button>
            <button type="button" disabled={saving} onClick={() => setConfirmDelete(false)}>취소</button>
          </div>
        ) : <button type="button" disabled={saving} onClick={() => setConfirmDelete(true)}>Block 삭제</button>)}
        <p role="status" className="block-form__hint">{message}</p>
        </footer>
      </form>
    </section>
  )
}
