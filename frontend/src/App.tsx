import { PixelButton, PixelNotice } from './PixelControls'
import './PixelDay.css'
import type {PlanOptions} from './planRepeat'
import {planBlock,planPayload,type PlanScope} from './planBlock'
import {createTimelineDraft} from './timelineDraft'
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import './App.css'
import './PhaseEight.css'
import type { Block, BlockInput } from './block'
import {withRouteContext} from './placeIntervals'
import Timeline from './Timeline'
import BlockCreateForm from './BlockCreateForm'
import AuthGate from './AuthGate'
import { changeDeletion, moveBlockGroup, shiftBlock, loadBlocks, saveBlock, seoulDateTime } from './blockApi'
import { BlockPopover, type BlockAnchor } from './BlockPopover'
import {focusedTime} from './focusTime'
import { Focus, FocusMini } from './Focus'
import {canMeasure,useFocus,type FocusSession} from './useFocus'
import { PlacesAuth } from './placesApi'
import { isSubmissionPage, submissionPage } from './submissionNavigation'
import { AppLayout, FeatureStatus } from './AppLayout'
import { ArchiveView, Planner, PlanForm, PlansPreview } from './WorkspaceViews'
import { useWorkspaceChange, useWorkspaceRows } from './useWorkspace'
import type { Archive, Plan } from './workspaceApi'
import { Insight, LifeMap } from './TimeCharts'
import { periodBounds, summarizeTime } from './timeSummary'
import {DailyBlog} from './DailyBlog'
import { LifeOverview, PlacesView, RecordArea, SearchRecords } from './RecordViews'

export default function App() {
  return (
    <main className="workspace" data-pixel-theme="mocha">
      <AuthGate>{(token, query, userId,startToday,todayRequest) => <BlockWorkspace key={todayRequest} startToday={startToday || todayRequest>0} userId={userId} token={token} search={query} />}</AuthGate>
    </main>
  )
}

type LinkedRecord = {page:'Travel'|'Logbooks'|'Reading'; id:string}
  | {page:'Places';place:{id:string|null;name:string}}

function linkedScrollPositions(root:HTMLElement|null){
  return [root,root?.querySelector('.timeline__viewport'),root?.querySelector('.home-story')]
    .map(element=>({top:element?.scrollTop??0,left:element?.scrollLeft??0}))
}

function BlockWorkspace({ token, search,userId,startToday }: { startToday:boolean;userId:string; token: string; search: { value: string; revision: number } | null }) {
  const key='b-lock:view:'+userId
  const [restored]=useState(()=>{
    const saved=new URLSearchParams(sessionStorage.getItem(key)??'')
    const entry=new URL(window.location.href)
    const legacyHome=entry.pathname.toLowerCase().replace(/\/$/,'')==='/home' || /^#\/?home\/?$/i.test(entry.hash)
    const plannerEntry=/^\/(planner|focus)\/?$/i.test(entry.pathname) || /^#\/?(planner|focus)\/?$/i.test(entry.hash) || entry.searchParams.get('view')==='planner-focus'
    if(plannerEntry)return new URLSearchParams({page:'Planner & Focus'})
    return startToday || legacyHome || entry.searchParams.get('view')==='today' || (saved.has('page') && !isSubmissionPage(submissionPage(saved.get('page'))))
      ? new URLSearchParams() : saved
  })
  useEffect(()=>{
    const entry=new URL(window.location.href)
    const legacyHome=entry.pathname.toLowerCase().replace(/\/$/,'')==='/home' || /^#\/?home\/?$/i.test(entry.hash)
    if(legacyHome || /^\/(planner|focus)\/?$/i.test(entry.pathname) || /^#\/?(planner|focus)\/?$/i.test(entry.hash) || ['today','planner-focus'].includes(entry.searchParams.get('view')??'')){
      window.history.replaceState(window.history.state,'','/')
    }
  },[])
  const [view,setView]=useState<'Day'|'Week'|'Month'>(()=>restored.get('view')==='Week'?'Week':restored.get('view')==='Month'?'Month':'Day')
  const [navigation, setNavigation] = useState({ page: submissionPage(restored.get('page'))||'Timeline & Blog', search })
  const page = navigation.search === search ? navigation.page : 'Search'
  function navigate(requested: string) {
    const name=submissionPage(requested)??'Timeline & Blog'
    setBlogSelection(null)
    setArchiveId('')
    setMapPick(null)
    if(!isSubmissionPage(name)){
      setDate(seoulDateTime(new Date()).date)
      setView('Day')
      setSavedPosition(null)
    }
    setNavigation({ page: isSubmissionPage(name) ? name : 'Timeline & Blog', search })
    setAnchor(null)
  }
  const [date, setDate] = useState(() => restored.get('date')||seoulDateTime(new Date()).date)
  const [mapPick, setMapPick] = useState<{key:string; ids:string[]} | null>(null)
  const [blogEditing,setBlogEditing]=useState(false)
  const [blogSelection,setBlogSelection] = useState<{date:string; id:string} | null>(()=>restored.get('block')?{date,id:restored.get('block')!}:null)
  const [archiveId, setArchiveId] = useState(restored.get('archive')??'')
  useEffect(()=>{sessionStorage.setItem(key,new URLSearchParams({page,date,view,archive:archiveId,block:blogSelection?.id??''}).toString())},[key,page,date,view,archiveId,blogSelection])
  const [savedPosition, setSavedPosition] = useState<{ date: string; time: string } | null>(null)
  const [anchor, setAnchor] = useState<BlockAnchor | null>(null)
  const [linkedRecord,setLinkedRecord]=useState<LinkedRecord|null>(null)
  const relatedOrigin=useRef<{date:string;view:typeof view;scroll:ReturnType<typeof linkedScrollPositions>}|null>(null)
  const contentRef=useRef<HTMLDivElement>(null)
  const restoreScroll=useRef<ReturnType<typeof linkedScrollPositions>|null>(null)
  function openLinkedRecord(record:LinkedRecord){
    if(anchor && !window.confirm('작성 중인 Block을 저장하지 않고 상세 화면으로 이동할까요?'))return
    relatedOrigin.current={date,view,scroll:linkedScrollPositions(contentRef.current)}
    window.history.pushState({...window.history.state,bLockLinked:true},'')
    setLinkedRecord(record)
    setNavigation({page:record.page,search})
    setArchiveId('id' in record?record.id:'')
    setAnchor(null)
    if(contentRef.current)contentRef.current.scrollTop=0
  }
  const restoreRelated=useEffectEvent(()=>{
    const origin=relatedOrigin.current
    if(!origin)return
    if(anchor && !window.confirm('작성 중인 Block을 저장하지 않고 이전 화면으로 돌아갈까요?')){
      window.history.pushState({...window.history.state,bLockLinked:true},'')
      return
    }
    restoreScroll.current=origin.scroll
    relatedOrigin.current=null
    setLinkedRecord(null)
    setNavigation({page:'Timeline & Blog',search})
    setDate(origin.date)
    setView(origin.view)
    setArchiveId('')
    setAnchor(null)
  })
  useEffect(()=>{
    const back=(event:PopStateEvent)=>{if(!event.state?.bLockLinked)restoreRelated()}
    window.addEventListener('popstate',back)
    return ()=>window.removeEventListener('popstate',back)
  },[])
  useEffect(()=>{
    if(page!=='Timeline & Blog' || !restoreScroll.current)return
    const scroll=restoreScroll.current
    let next=0
    const frame=requestAnimationFrame(()=>{
      next=requestAnimationFrame(()=>{
        const root=contentRef.current
        const targets=[root,root?.querySelector('.timeline__viewport'),root?.querySelector('.home-story')]
        targets.forEach((element,i)=>element?.scrollTo(scroll[i].left,scroll[i].top))
        restoreScroll.current=null
      })
    })
    return ()=>{cancelAnimationFrame(frame);cancelAnimationFrame(next)}
  },[page])

  const [loadedBlocks, setBlocks] = useState<Block[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [revision, setRevision] = useState(0)
  const pendingDetail=useRef(restored.get('detail'))
  useEffect(()=>{
    if(loading || !pendingDetail.current)return
    const block=loadedBlocks.find(b=>b.id===pendingDetail.current)
    const frame=requestAnimationFrame(()=>{
      pendingDetail.current=null
      if(!block || page!=='Timeline & Blog')return
      const element=Array.from(document.querySelectorAll<HTMLElement>('[data-block]')).find(el=>el.dataset.block===block.id)
      if(element)setAnchor({element,block,date})
    })
    return ()=>cancelAnimationFrame(frame)
  },[loading,loadedBlocks,page,date])
  useEffect(()=>{
    if(pendingDetail.current)return
    const params=new URLSearchParams(sessionStorage.getItem(key)??'')
    if(anchor?.block && page==='Timeline & Blog')params.set('detail',anchor.block.id)
    else params.delete('detail')
    sessionStorage.setItem(key,params.toString())
  },[anchor,key,page,date,view,blogSelection,archiveId])
  const pendingLoad = useRef<AbortController | null>(null)
  const pendingSave = useRef<AbortController | null>(null)

  useEffect(() => () => pendingSave.current?.abort(), [])

  useEffect(() => {
    const controller = new AbortController()
    pendingLoad.current = controller
    async function refresh() {
      try {
        const list = await loadBlocks(token, controller.signal)
        if (!controller.signal.aborted) {
          setBlocks(list)
          setLoadError('')
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setLoadError(error instanceof Error ? error.message : 'Timeline을 불러올 수 없습니다.')
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void refresh()
    return () => controller.abort()
  }, [token, revision])

  function reload() {
    pendingLoad.current?.abort()

    setLoadError('')
    setRevision(current => current + 1)
  }

  async function addBlock(input:BlockInput, planned=false, scope:PlanScope='one',options?:PlanOptions) {
    if (planned) {
      const plan=anchor?.editPlan
      const schedule=planPayload(input,plan,options?.allDay)
      const due=options?.deadline
      const onlyDue=options?.schedule===false
      const deadline=due && {kind:'deadline',title:schedule.title,day:due.day,start_time:due.time,end_time:null,
        draft:{...(onlyDue?plan?.draft:{}),...(onlyDue && {activityName:input.activityName,place:input.place,placeId:input.placeId,people:input.people,menus:input.menus,amountKrw:input.amountKrw}),memo:input.memo},...(plan && {done:plan.done})}
      const saved=await planActions.change('plans',plan?'PATCH':'POST',{
        ...(onlyDue?deadline:schedule),...(!onlyDue && deadline && {deadline}),...(options?.rule && {rule:options.rule}),...(plan?.series_id && {scope})},plan?.id)
      if (!saved) throw new Error('예정 기록을 저장하지 못했어요.')
      setDate(onlyDue && due?due.day:input.startDate)
      setAnchor(null)
      return
    }
    const controller = new AbortController()
    pendingSave.current = controller
    try {
      const source=anchor?.editPlan?{plan:anchor.editPlan.id}:anchor?.source
      const saved = await saveBlock(source && input.context ? { ...input, context: {...input.context,source,
        ...(anchor?.editPlan && {add:[...new Set([...(anchor.editPlan.draft?.archiveIds??[]).filter(id=>!input.context!.remove.includes(id) && id!==input.context!.details['자동 연결 여행']),...input.context.add])],remove:[]})} } : input, token, controller.signal, anchor?.block?.id)
      if (controller.signal.aborted) return
      setBlocks(current => [...current.filter(block => block.id !== saved.id), saved])
      if(page==='Logbooks')setArchiveRevision(n=>n+1)
      if(anchor?.focusSeed)focus.refresh()
      if (anchor?.plan || anchor?.editPlan) plans.reload()
      if (input.context?.create.length) archives.reload()
      setMapPick(null)
      setDate(saved.startDate)
      if (!anchor?.block) setSavedPosition({ date: saved.startDate, time: saved.startTime })
      setAnchor(null)
      reload()
    } finally {
      pendingSave.current = null
    }
  }

  async function moveBlock(block: Block, delta: number, edge?:string) {
    const shift = (day:string,time:string) => seoulDateTime(new Date(Date.parse(day+'T'+time+'+09:00')+delta*60000))
    const start=edge==='end'?{date:block.startDate,time:block.startTime}:shift(block.startDate,block.startTime)
    const end=edge==='start'?{date:block.endDate,time:block.endTime}:shift(block.endDate,block.endTime)
    const controller=new AbortController()
    pendingSave.current=controller
    try {
      const saved=await saveBlock({...block,startDate:start.date,startTime:start.time,endDate:end.date,endTime:end.time},token,controller.signal,block.id)
      if (!controller.signal.aborted) {
        setBlocks(current => current.map(item => item.id === saved.id ? saved : item))
        reload()
      }
    } finally { pendingSave.current=null }
  }

  const [lastMove,setLastMove]=useState<{blocks:Block[];delta:number}|null>(null)
  const [undoError,setUndoError]=useState('')
  const movingGroup=useRef(false)
  async function moveGroup(group:Block[],delta:number,undo=false){
    if(movingGroup.current)throw new Error('이동을 저장 중입니다.')
    movingGroup.current=true
    try{
      await moveBlockGroup(group,delta,token,AbortSignal.timeout(10000))
      const shifted=new Map(group.map(b=>[b.id,shiftBlock(b,delta)]))
      pendingLoad.current?.abort()
      setBlocks(current=>current.map(b=>{const next=shifted.get(b.id);return next?{...b,startDate:next.startDate,startTime:next.startTime,endDate:next.endDate,endTime:next.endTime}:b}))
      setLastMove(undo?null:{blocks:[...shifted.values()],delta})
      setUndoError('')
      reload()
    }finally{movingGroup.current=false}
  }
  const undoKey=key+':server-deletions'
  const [lastDeletion,setLastDeletion]=useState<{id:string;deadline:number;block?:Block}|null>(()=>{
    try {
      const pending=Object.entries(JSON.parse(sessionStorage.getItem(undoKey)??'{}') as Record<string,number>)
        .sort(([,a],[,b])=>b-a)[0]
      return pending && Number.isFinite(pending[1]) && pending[1]>Date.now() ? {id:pending[0],deadline:pending[1]} : null
    } catch { return null }
  })
  const deletionRequest=useRef(false)
  const [undoing,setUndoing]=useState(false)
  const [deleteError,setDeleteError]=useState('')
  const blocks=useMemo(()=>withRouteContext(loadedBlocks),[loadedBlocks])
  useEffect(()=>{
    sessionStorage.setItem(undoKey,JSON.stringify(lastDeletion ? {[lastDeletion.id]:lastDeletion.deadline} : {}))
    if(!lastDeletion)return
    const timer=setTimeout(()=>setLastDeletion(current=>current===lastDeletion ? null : current),
      Math.max(0,lastDeletion.deadline-Date.now()))
    return ()=>clearTimeout(timer)
  },[lastDeletion,undoKey])

  async function removeBlock(id:string){
    if(deletionRequest.current)throw new Error('이전 삭제 요청이 끝난 뒤 다시 시도하세요.')
    deletionRequest.current=true
    try{
      const deadline=await changeDeletion(id,false,token,AbortSignal.timeout(8000))
      const block=loadedBlocks.find(item=>item.id===id)
      pendingLoad.current?.abort()
      setBlocks(rows=>rows.filter(item=>item.id!==id))
      setLastDeletion({id,deadline,block})
      setDeleteError('')
      setAnchor(null)
      reload()
    }finally{deletionRequest.current=false}
  }

  async function undoDelete(){
    if(!lastDeletion || lastDeletion.deadline<=Date.now() || deletionRequest.current)return
    deletionRequest.current=true
    setUndoing(true)
    try{
      await changeDeletion(lastDeletion.id,true,token,AbortSignal.timeout(8000))
      const {block}=lastDeletion
      if(block){
        pendingLoad.current?.abort()
        setBlocks(rows=>rows.some(item=>item.id===block.id) ? rows : [...rows,block])
      }
      setLastDeletion(null)
      setDeleteError('')
      reload()
    }catch{
      setDeleteError('실행 취소 결과를 확인하지 못했습니다. 기록을 다시 조회하세요.')
      reload()
    }finally{
      deletionRequest.current=false
      setUndoing(false)
    }
  }

  const undoWithKeyboard=useEffectEvent((event:KeyboardEvent)=>{
    if(event.defaultPrevented || event.repeat || event.isComposing || event.shiftKey || event.altKey
      || event.metaKey===event.ctrlKey || event.key.toLowerCase()!=='z' || !lastDeletion
      || lastDeletion.deadline<=Date.now() || deletionRequest.current)return
    if(event.composedPath().some(item=>item instanceof HTMLElement
      && (item.isContentEditable || item.matches('input,textarea,select,[role="textbox"]'))))return
    event.preventDefault()
    void undoDelete()
  })
  useEffect(()=>{
    const onKey=(event:KeyboardEvent)=>undoWithKeyboard(event)
    window.addEventListener('keydown',onKey)
    return ()=>window.removeEventListener('keydown',onKey)
  },[])

  const groups = useWorkspaceRows(token, 'groups')
  const watchedKey=key+':active-focus'
  const focus=useFocus(token,watchedKey)
  const [focusPlanId,setFocusPlanId]=useState('')
  const plans = useWorkspaceRows(token, 'plans')
  const archives = useWorkspaceRows(token, 'archives')
  const planActions = useWorkspaceChange(token, plans.reload)
  async function recordAsPlanned(plan:Plan) {
    const draft=plan.draft
    const start=plan.start_time?.slice(0,5)
    const end=plan.end_time?.slice(0,5) ?? draft?.endClock
    if (!plan.day || !start || !end) throw new Error('실제 시각을 입력하려면 수정 후 기록을 선택하세요.')
    const controller=new AbortController()
    pendingSave.current=controller
    try {
      await saveBlock({
        activityName:draft?.activityName ?? plan.title,place:draft?.place??'',placeId:draft?.placeId,category:draft?.category??null,
        startDate:plan.day,startTime:start,startAccuracy:draft?.startAccuracy??'exact',
        endDate:new Date(Date.parse(plan.day)+(draft?.endOffset??0)*86400000).toISOString().slice(0,10),
        endTime:end,endAccuracy:draft?.endAccuracy??'exact',people:draft?.people??null,menus:draft?.menus??null,
        memo:draft?.memo??null,amountKrw:draft?.amountKrw??null,
        context:{type:draft?.activityType??null,details:draft?.details??{},source:{plan:plan.id},add:(draft?.archiveIds??[]).filter(id=>id!==draft?.details?.['자동 연결 여행']),remove:[],create:draft?.newArchives??[]}
      },token,controller.signal)
      if (!controller.signal.aborted) {reload();plans.reload();archives.reload()}
    } finally {pendingSave.current=null}
  }
  async function movePlan(plan:Plan,input:Block,element:HTMLElement){
    if(plan.series_id){setAnchor({element,editPlan:plan,seed:input});return}
    if(!await planActions.change('plans','PATCH',plan.kind==='deadline'?{kind:plan.kind,title:plan.title,day:input.startDate,start_time:input.startTime,end_time:null,done:plan.done,draft:plan.draft}:planPayload(input,plan),plan.id))throw new Error('일정 이동 실패')
  }
  async function deletePlan(plan:Plan,scope:PlanScope='one'){
    const saved=plan.series_id?await planActions.change('plans','PATCH',{kind:plan.kind,title:plan.title,day:plan.day,
      start_time:plan.start_time?.slice(0,5),end_time:plan.end_time?.slice(0,5),done:plan.done,scope,removing:true},plan.id):
      await planActions.change('plans','DELETE',undefined,plan.id)
    if(!saved)throw new Error('예정 기록을 삭제하지 못했어요.')
    setAnchor(null)
  }
  function plansPreview(upcoming = false) {
    if (plans.loading) return <p role="status">계획을 불러오는 중…</p>
    if (plans.error) return <p role="alert">{plans.error} <button type="button" onClick={plans.reload}>다시 불러오기</button></p>
    return <PlansPreview plans={plans.rows as Plan[]} upcoming={upcoming} onOpen={() => navigate('Planner')} />
  }
  const [calendarRevision,setCalendarRevision]=useState(0)
  const homeTime = useMemo(() => summarizeTime(blocks, ...periodBounds(date, 'day')), [blocks, date])
  const home = page === 'Home'
  const editing = anchor?.block
  const scheduled=anchor?.editPlan
  const scheduledBlock=scheduled && planBlock(scheduled.kind==='deadline'?{...scheduled,kind:'schedule',title:scheduled.title,draft:{...scheduled.draft,activityName:scheduled.title}}:scheduled)
  const time = page === 'Timeline & Blog'
  const draftStore=useMemo(()=>anchor && (home||time) ? createTimelineDraft() : null,[anchor,home,time])

  const sidebarRef=useRef<HTMLDivElement>(null)
  const [focusNotice,setFocusNotice]=useState('')
  const [savedFocus,setSavedFocus]=useState<Block|null>(null)
  const [archiveRevision,setArchiveRevision]=useState(0)
  const attemptedFocus=useRef(new Set<string>())
  function measuredInput(session:FocusSession):BlockInput{
    const start=seoulDateTime(new Date(session.marks[0]))
    const end=seoulDateTime(new Date(session.ended_ms!))
    const draft=(plans.rows as Plan[]).find(p=>p.id===session.plan_id)?.draft
    const archiveIds=[...new Set([...(draft?.archiveIds??[]).filter(id=>id!==draft?.details?.['자동 연결 여행']),...(session.logbook_id?[session.logbook_id]:[])])]
    return {
      activityName:session.title,category:draft?.category??null,place:draft?.place??'',placeId:draft?.placeId,
      people:draft?.people??null,menus:draft?.menus??null,memo:draft?.memo??null,amountKrw:draft?.amountKrw??null,
      activityType:draft?.activityType,details:draft?.details,archiveIds,
      startDate:start.date,startTime:start.time,endDate:end.date,endTime:end.time,startAccuracy:'exact',endAccuracy:'exact',
      context:{creationKey:session.id,type:draft?.activityType??null,details:draft?.details??{},add:archiveIds,
        remove:[],create:draft?.newArchives??[],source:{session:session.id,focusedMs:focusedTime(session.marks,session.ended_ms!)}}
    }
  }
  function recordFocus(element:HTMLElement,session:FocusSession,block?:Block){
    const focusSeed=measuredInput(session)
    setAnchor({element,source:focusSeed.context!.source,focusSeed,block:block?{...block,startDate:focusSeed.startDate,
      startTime:focusSeed.startTime,endDate:focusSeed.endDate,endTime:focusSeed.endTime}:undefined})
  }

  const storeFinishedFocus=useEffectEvent(async(session:FocusSession)=>{
    setSavedFocus(null)
    const input=measuredInput(session)
    if(!input.activityName.trim() && !input.place.trim() && !input.placeId){
      if(sidebarRef.current && !anchor)recordFocus(sidebarRef.current,session)
      setFocusNotice('활동명이나 장소를 보완해 주세요. 측정 이력에서 이어서 작성할 수 있어요.')
      return
    }
    setFocusNotice('측정 결과를 Block으로 저장하는 중…')
    try{
      const saved=await saveBlock(input,token,AbortSignal.timeout(15000))
      setBlocks(current=>[...current.filter(b=>b.id!==saved.id),saved])
      if(!anchor){setDate(saved.startDate);setSavedPosition({date:saved.startDate,time:saved.startTime})}
      if(saved.archiveIds?.length)setArchiveRevision(n=>n+1)
      if(input.context?.create.length)archives.reload()
      setSavedFocus(saved)
      setFocusNotice(saved.startDate+' · '+saved.activityName+' Block을 저장했어요.')
      focus.refresh()
      reload()
    }catch(error){
      const reason=error instanceof Error && error.name==='Error'?error.message:'서버 응답을 확인할 수 없어요.'
      setFocusNotice(reason+' 측정 결과는 이력에 남아 있어요. 측정 이력에서 저장을 다시 시도하세요.')
      focus.refresh()
    }
  })
  const {current:runningFocus,sessions:focusHistory}=focus
  // Only sessions seen running enter automatic saving. Older unfinished records stay under user control.
  useEffect(()=>{
    const watched=new Set<string>(JSON.parse(localStorage.getItem(watchedKey)??'[]'))
    if(runningFocus)watched.add(runningFocus.id)
    for(const session of focusHistory){
      if(session.ended_ms===null || !watched.has(session.id))continue
      if(session.recorded){watched.delete(session.id);continue}
      if((session.plan_id && (plans.loading || plans.error)) || attemptedFocus.current.has(session.id))continue
      attemptedFocus.current.add(session.id)
      void storeFinishedFocus(session)
    }
    localStorage.setItem(watchedKey,JSON.stringify([...watched]))
  },[runningFocus,focusHistory,plans.loading,plans.error,watchedKey])
  const watchedFocus=new Set<string>(JSON.parse(localStorage.getItem(watchedKey)??'[]'))
  const savedSessions=new Set(loadedBlocks.flatMap(b=>b.sources?.map(s=>s.sessionId)??[]))
  const liveFocus=focus.sessions.filter(s=>!s.recorded && !savedSessions.has(s.id) && (s.ended_ms===null || watchedFocus.has(s.id)))
  const focusPlan=(plans.rows as Plan[]).find(plan=>plan.id===focusPlanId && canMeasure(plan))
  function selectFocusPlan(plan?:Plan){
    if(focus.canStart && (!plan || canMeasure(plan)))setFocusPlanId(plan?.id??'')
  }

  function openFocusPlan(plan:Plan){
    selectFocusPlan(plan)
    const panel=document.querySelector('.focus-panel')
    if(page==='Planner & Focus')panel?.scrollIntoView({block:'nearest'})
    else navigate('Planner & Focus')
  }

  const pixelDay = time && view === 'Day'
  return (
    <PlacesAuth.Provider value={token}><AppLayout page={page} onNavigate={navigate} sidebarRef={sidebarRef} contentRef={contentRef}
      focusMini={<FocusMini focus={focus} onOpen={()=>navigate('Planner & Focus')}/>}>
      {lastMove&&<div role="status">체류 구간 이동됨 <button onClick={()=>moveGroup(lastMove.blocks,-lastMove.delta,true).catch(()=>setUndoError('원래 위치로 복원하지 못했어요. 현재 기록을 확인하세요.'))}>이동 실행 취소</button>{undoError}</div>}
      {lastDeletion && <div className="block-undo-toast" data-pixel-controls>
        <PixelNotice kind="success">Block이 삭제되었습니다. · <PixelButton disabled={undoing} onClick={()=>void undoDelete()}>실행 취소</PixelButton></PixelNotice>
      </div>}
      {deleteError && (pixelDay ? <div className="day-notice" data-pixel-controls><PixelNotice kind="error">{deleteError} <PixelButton onClick={()=>{setDeleteError('');reload()}}>재조회</PixelButton></PixelNotice></div>
        : <p role="alert">{deleteError} <button onClick={()=>{setDeleteError('');reload()}}>재조회</button></p>)}
      {focusNotice && <p role="status">{focusNotice} {savedFocus && !anchor && <button onClick={()=>{
        navigate('Timeline & Blog')
        setView('Day')
        setDate(savedFocus.startDate)
        setBlogSelection({date:savedFocus.startDate,id:savedFocus.id})
        setSavedPosition({date:savedFocus.startDate,time:savedFocus.startTime})
      }}>Timeline에서 보기</button>} <button onClick={()=>setFocusNotice('')}>닫기</button></p>}
      {page!=='Planner & Focus' && focus.error && <p role="alert">{focus.error} <button onClick={focus.refresh}>다시 확인</button></p>}
      {linkedRecord?.page===page && <div className="linked-back" data-pixel-controls>
        <PixelButton onClick={()=>window.history.back()}>← 이전 화면</PixelButton>
      </div>}
      {(home || time || linkedRecord) && (
        <div className="day-workspace" hidden={!home && !time} data-home={home || undefined} data-pixel-journal={!home || undefined} data-pixel-day={!home && view==='Day' || undefined} data-pixel-controls={time || undefined}>
          <h2 className="page-title">{home?'Home':'Timeline & Blog'}</h2>
          <div className={home ? 'home-grid' : 'home-grid home-grid--time'}>
            <div className="home-timeline">
              <Timeline navigationLocked={!!anchor || blogEditing} liveFocus={liveFocus} archives={archives.rows as Archive[]} onOpenTravel={id=>openLinkedRecord({page:'Travel',id})} token={token} calendarRevision={calendarRevision} onMoveGroup={moveGroup} onMovePlan={movePlan} draftStore={draftStore} selection={anchor?.selection} view={home?'Day':view} setView={setView} plans={plans.rows as Plan[]} highlights={mapPick?.ids} selectedId={anchor?.block?.id ?? (!home && view==='Week' && blogSelection?.date===date ? blogSelection.id : undefined)} onMove={moveBlock} key={home ? 'compact' : 'detail'} compact={home} blocks={loadedBlocks} date={date} savedPosition={savedPosition} onDate={next => { setBlogSelection(null); setAnchor(null); setSavedPosition(null); setMapPick(null); setDate(next) }}
                onSelectWeekBlock={(nextDate, block) => {
                  setSavedPosition(null)
                  setMapPick(null)
                  setDate(nextDate)
                  setBlogSelection({date:nextDate,id:block.id})
                }} onAdd={next => {
                  if (time && next.block && next.date) {
                    setDate(next.date)
                    setBlogSelection({date:next.date,id:next.block.id})
                  }
                  if(next.editPlan && next.date)setDate(next.date)
                  setAnchor(next)
                }}
                loading={loading} error={loadError} onRetry={reload} />
            </div>
            <div className="home-story">
              {loading || loadError ? <section className="surface feature-status">
                <h2>Daily Blog</h2><p>{loading ? '기록을 불러오는 중…' : '기록을 불러오지 못했어요.'}</p>
              </section> : <DailyBlog editorial={!home} onOpenArchive={archive=>{
                const destination=archive.kind==='travel'?'Travel':archive.kind==='reading'?'Reading':'Logbooks'
                openLinkedRecord({page:destination,id:archive.id})
              }} onOpenPlace={place=>openLinkedRecord({page:'Places',place})} archives={archives.rows as Archive[]} onEditingChange={setBlogEditing} onMetadataChange={()=>setCalendarRevision(n=>n+1)} token={token} selectedId={!home && blogSelection?.date === date ? blogSelection.id : undefined} detail={!home} highlights={mapPick?.ids} blocks={blocks} date={date} onOpen={(block, element) => {
                setSavedPosition({ date, time: block.startDate === date ? block.startTime : '00:00' })
                if (time) setBlogSelection({date,id:block.id})
                setAnchor({ block, element })
              }} />}
            </div>
            {home && (
              <div className="home-summary">
                <section className="feature-status planner-preview"><h2>Planner</h2>{plansPreview()}{!plans.loading && !plans.error && plansPreview(true)}</section>
                {!loading && !loadError && <LifeMap data={homeTime} selection={mapPick?.key} onPick={(key,ids) => setMapPick(key && key !== mapPick?.key ? {key,ids} : null)} />}
                {!loading && !loadError && <LifeOverview blocks={blocks} archives={archives.rows as Archive[]} groups={groups.rows as {id:string;title:string}[]} status={archives.error || (archives.loading ? '불러오는 중…' : '')} onOpen={(page,id) => {navigate(page); setArchiveId(id)}} />}
              </div>
            )}
          </div>

        </div>
      )}
      {home || time ? null : page === 'Planner & Focus' ? <div className="phase-eight planner-focus" data-pixel-controls><div>{
        plans.loading ? <p role="status">계획을 불러오는 중…</p>
          : plans.error ? <p role="alert">{plans.error} <button type="button" onClick={plans.reload}>다시 불러오기</button></p>
          : <>{planActions.error && <p role="alert">{planActions.error}</p>}
            <Planner archives={archives.rows as Archive[]} selectedId={focus.current ? focus.current.plan_id??undefined : focusPlan?.id} onSelect={openFocusPlan} canStart={focus.canStart} onPerform={recordAsPlanned} blocks={blocks} onRecord={(element, plan, block) => setAnchor({element,plan,source:{plan:plan.id},block,title:plan.title,date:plan.day ?? date,time:plan.start_time?.slice(0,5)})} plans={plans.rows as Plan[]} change={planActions.change} busy={planActions.busy} /></>
      }</div><Focus selectedPlan={focusPlan} onSelectPlan={selectFocusPlan} focus={focus} blocks={blocks} plans={plans.rows as Plan[]} archives={archives.rows as Archive[]} onRecord={recordFocus}/></div> : page === 'Logbooks' || page === 'Reading' || page === 'Travel' ? (
        loading ? <p role="status">활동을 불러오는 중…</p>
          : loadError ? <p role="alert">{loadError} <button type="button" onClick={reload}>다시 불러오기</button></p>
          : <ArchiveView onLogbookDeleted={()=>{plans.reload();focus.refresh()}} onOpenBlock={(block,element)=>setAnchor({block,element})} onLinksChanged={reload} plans={plans.rows as Plan[]} archiveRevision={archiveRevision} onSelect={setArchiveId} initialId={archiveId} key={page} page={page} blocks={blocks} token={token} onArchivesChanged={archives.reload} />
      ) : page === 'Search' || page === 'Insight' || ['People', 'Places', 'Finance', 'Health'].includes(page) ? (
        loading ? <p role="status">기록을 불러오는 중…</p>
          : loadError ? <p role="alert">{loadError} <button type="button" onClick={reload}>다시 불러오기</button></p>
          : page === 'Search' ? <SearchRecords onOpen={(block, element) => setAnchor({ block, element })} key={search?.revision} blocks={blocks} query={search?.value ?? ''} />
          : page === 'Insight' ? <>
            <Insight blocks={blocks} date={date} onDate={next=>{setMapPick(null);setDate(next)}} />
            <details className="surface feature-status">
              <summary>Life Map · Life Overview</summary>
              <LifeMap data={homeTime} selection={mapPick?.key} onPick={(key,ids)=>setMapPick(key && key!==mapPick?.key ? {key,ids} : null)} />
              {mapPick && <button type="button" onClick={()=>{
                navigate('Timeline & Blog')
                setView('Day')
                setMapPick(mapPick)
              }}>선택한 활동을 Timeline에서 보기</button>}
              <LifeOverview blocks={blocks} archives={archives.rows as Archive[]} groups={groups.rows as {id:string;title:string}[]} status={archives.error || (archives.loading ? '불러오는 중…' : '')} onOpen={(next,id)=>{navigate(next);setArchiveId(id)}} />
            </details>
          </>
          : page === 'Places' ? <PlacesView initialPlace={linkedRecord?.page==='Places'?linkedRecord.place:undefined} blocks={blocks} onOpen={(block,element)=>setAnchor({block,element})} />
          : <RecordArea key={page} page={page} blocks={blocks} />
      ) : <FeatureStatus title={page} />}
          {anchor && (
            <BlockPopover pixelDay={time} anchor={anchor} onClose={() => setAnchor(null)}>
              {scheduled && (home || time && (view==='Day' || view==='Week')) && canMeasure(scheduled) &&
                <button type="button" disabled={!focus.canStart} onClick={()=>{openFocusPlan(scheduled)}}>Focus 연결</button>}
              {anchor.source && <p>{'plan' in anchor.source ? '계획에 연결 · 실제 활동 시각을 확인하세요.' : `집중 ${Math.floor(anchor.source.focusedMs / 1000)}초 · 저장하면 이 Block에 측정 시작·종료 시각을 적용합니다.`}</p>}
              {time && editing && <button onClick={()=>setAnchor({element:anchor.element,seed:{...editing},date:editing.startDate,time:editing.startTime})}>Block 복제</button>}
              {scheduled && !scheduledBlock ? <PlanForm archives={archives.rows as Archive[]} plan={scheduled} busy={planActions.busy} onSubmit={async body=>{
                const saved=await planActions.change('plans','PATCH',body,scheduled.id)
                if(saved)setAnchor(null)
                return saved
              }}/> : <BlockCreateForm pixelDay={time} entry={anchor.entry} plan={scheduled}
                onConvert={scheduled && scheduled.kind!=='deadline' && scheduled.outcome!=='recorded' ? input=>addBlock(input,false) : undefined} onDraft={draftStore?.publish} measuredTime={!!anchor.focusSeed} allowPlan={(home||time) && !editing && !scheduled && !anchor.source} seed={scheduled ? {context:{type:null,details:{},create:scheduled.draft?.newArchives??[],add:[],remove:[]}} : anchor.plan ? {
                ...anchor.plan.draft, archiveIds:anchor.plan.draft?.archiveIds?.filter(id=>id!==anchor.plan?.draft?.details?.['자동 연결 여행']), activityName:anchor.plan.draft?.activityName ?? anchor.plan.title, endTime:anchor.plan.end_time?.slice(0,5) ?? anchor.plan.draft?.endClock,
                endDate:anchor.plan.day && !anchor.plan.draft?.allDay ? new Date(Date.parse(anchor.plan.day)+(anchor.plan.draft?.endOffset??0)*86400000).toISOString().slice(0,10) : undefined,
                context:{type:null,details:{},create:anchor.plan.draft?.newArchives??[],add:[],remove:[]}
              }:anchor.focusSeed??anchor.seed} initialTitle={anchor.title} archives={archives.rows as Archive[]} history={blocks} key={scheduled?.id ?? anchor.block?.id ?? (anchor.source && ('plan' in anchor.source ? anchor.source.plan : anchor.source.session)) ?? `${anchor.date ?? date}-${anchor.time ?? ''}-${anchor.entry??''}`}
                onAddBlock={addBlock} initialDate={anchor.date ?? date} initialTime={anchor.time ?? (draftStore ? seoulDateTime(new Date()).time : undefined)} block={scheduledBlock?{...scheduledBlock,...anchor.seed}:anchor.block}
                onDelete={scheduled ? scope=>deletePlan(scheduled,scope) : editing ? () => removeBlock(editing.id) : undefined} />}
            </BlockPopover>
          )}
    </AppLayout></PlacesAuth.Provider>
  )
}
