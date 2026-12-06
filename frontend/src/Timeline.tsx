import { ActivityBlock } from './ActivityBlock'
import { LifeFlower } from './LifeFlower'
import { lifeGardenPalette } from './lifeGarden'
import './PeriodTimeline.css'
import {useDaySwipe} from './useDaySwipe'
import type {FocusSession} from './useFocus'
import { DayDeadlineLayer } from './DayDeadlineLayer'
import { DayPlaceTrays } from './DayPlaceTrays'
import { PixelButton, PixelNotice, PixelSegmented } from './PixelControls'
import { PixelIcon } from './PixelIcon'
import {planBlock,planPayload} from './planBlock'
import type {createTimelineDraft} from './timelineDraft'
import {dayPlaceIntervals,visitMembers,withRouteContext} from './placeIntervals'
import {isTravelBlock} from './blockDetails'
import {TravelRoute} from './TravelRoute'
import {PlaceLabel} from './PlaceLabel'
import type {Archive,Plan} from './workspaceApi'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { getTimelineSegments } from './block'
import type { BlockAnchor } from './BlockPopover'
import type { Block } from './block'
import { seoulDateTime } from './blockApi'
import './Timeline.css'
import {blogRequest} from './blogApi'
import { categoryColor } from './categories'

const visibleHours = [24,16,12,8]
type CalendarDay={day:string;title:string;starred:boolean}

function minutes(time: string) {
  const [hour, minute] = time.split(':').map(Number)
  return hour * 60 + minute
}

function placeSegments(blocks: Block[], date: string) {
  const laneEnds: number[] = []
  const segments=getTimelineSegments(blocks, date).map(segment => {
    const start = minutes(segment.start)
    const end = minutes(segment.end)
    let lane = laneEnds.findIndex(time => time <= start)
    if (lane === -1) lane = laneEnds.length
    if(!isTravelBlock(segment.block))laneEnds[lane] = Math.max(start + 1, end)
    return { ...segment, lane, startMinute: start, endMinute: end }
  })
  return segments
}

// Only simultaneous activities share the width of a weekday.
function weekWidths(segments:ReturnType<typeof placeSegments>){
  const widths=new Map<string,number>()
  let group:typeof segments=[]
  let end=-1
  function finish(){
    const count=Math.max(1,...group.map(s=>s.lane+1))
    for(const {block} of group)widths.set(block.id,count)
    group=[]
  }
  for(const segment of segments){
    if(segment.startMinute>=end){finish();end=-1}
    group.push(segment)
    end=Math.max(end,segment.endMinute,segment.startMinute+1)
  }
  finish()
  return widths
}

function originalTime(block: Block) {
  const start = block.startAccuracy === 'estimated' ? '약 ' : ''
  const end = block.endAccuracy === 'estimated' ? '약 ' : ''
  return `${block.startDate} ${start}${block.startTime} – ${block.endDate} ${end}${block.endTime}`
}

function scrollToMinute(viewport: HTMLDivElement | null, minute: number, hourHeight: number) {
  if (viewport) viewport.scrollTop = Math.max(0, (minute / 60 - 1) * hourHeight)
}

const dayMs=86400000
const firstDay=Date.parse('0001-01-01')
const lastDay=Date.parse('9999-12-31')
function boundedWeekStart(day:string,offset=0){
  const ms=Math.max(firstDay,Math.min(lastDay-6*dayMs,Date.parse(day)+offset*dayMs))
  return new Date(ms).toISOString().slice(0,10)
}

function weekContaining(day:string) {
  const weekday=(new Date(day+'T00:00:00Z').getUTCDay()+6)%7
  return boundedWeekStart(day,-weekday)
}

function shiftDate(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

const noDraft = () => null
const noSubscription = () => () => {}

function FocusMark({session,day,hourHeight}:{session:FocusSession;day:string;hourHeight:number}){
  const [now,setNow]=useState(Date.now)
  const midnight=Date.parse(day+'T00:00+09:00')
  const start=Math.max(midnight,session.marks[0])
  const end=Math.min(midnight+86400000,session.ended_ms??now)
  useEffect(()=>{
    if(session.ended_ms!==null || midnight+86400000<Date.now())return
    const timer=setInterval(()=>setNow(Date.now()),1000)
    return ()=>clearInterval(timer)
  },[midnight,session.ended_ms])
  if(end<start || start>=midnight+86400000)return null
  const status=session.ended_ms!==null?'저장 대기':session.marks.length%2?'측정 중':'일시정지'
  return <div className="timeline__focus-mark" style={{top:(start-midnight)*hourHeight/3600000,
    height:Math.max(2,(end-start)*hourHeight/3600000)}}><span>{status} · {session.title}</span></div>
}

export default function Timeline({ navigationLocked,liveFocus=[],onMoveGroup,archives,onOpenTravel,token,calendarRevision,draftStore, selection,view,setView,plans:storedPlans,onMovePlan, highlights, selectedId, onMove, compact, blocks:storedBlocks, date, savedPosition, onDate, onAdd, onSelectWeekBlock, loading, error, onRetry }: {
  navigationLocked?:boolean
  liveFocus?:FocusSession[]
  onMoveGroup?:(group:Block[],delta:number)=>Promise<void>
  token:string
  archives:Archive[]
  onOpenTravel:(id:string)=>void
  calendarRevision:number
  draftStore?: ReturnType<typeof createTimelineDraft> | null
  selection?:{start:number;end:number}
  view:'Day'|'Week'|'Month'
  setView:(v:'Day'|'Week'|'Month')=>void
  onMovePlan:(plan:Plan,input:Block,element:HTMLElement)=>Promise<void>
  plans:Plan[]
  selectedId?: string
  onMove: (block: Block, delta: number,edge?:string) => Promise<void>
  highlights?: string[]
  compact: boolean
  blocks: Block[]
  date: string
  savedPosition: { date: string; time: string } | null
  onDate: (date: string) => void
  onAdd: (anchor: BlockAnchor) => void
  onSelectWeekBlock: (date: string, block: Block) => void
  loading: boolean
  error: string
  onRetry: () => void
}) {

  const published=useSyncExternalStore(draftStore?.subscribe??noSubscription,draftStore?.read??noDraft)
  const draft=view==='Month' && !published?.planned?null:published
  const weekday = new Date(date+'T12:00:00Z').toLocaleDateString('ko-KR',{ weekday:'long',timeZone:'UTC' })
  const draftLabel=draft?.editing?'수정 중':'입력 중'
  const previewPlan=(id:string)=>!!draft?.planned && (id===draft.block.id || id===draft.block.id+'-due')
  const plans=useMemo(()=>{
    if(!draft?.planned)return storedPlans
    const original=storedPlans.find(plan=>plan.id===draft.block.id)
    const plans=storedPlans.filter(plan=>plan.id!==original?.id)
    const schedule={done:false,...original,...planPayload(draft.block,original,draft.allDay),id:draft.block.id}
    if(draft.schedule)plans.push(schedule)
    if(draft.deadline){
      const id=draft.schedule?schedule.id+'-due':schedule.id
      plans.push({...schedule,id,draft:undefined,kind:'deadline',day:draft.deadline.day,start_time:draft.deadline.time,end_time:null})
    }
    return plans
  },[draft,storedPlans])
  const blocks=useMemo(()=>{
    if(!draft || draft.planned)return withRouteContext(storedBlocks)
    const index=storedBlocks.findIndex(b=>b.id===draft.block.id)
    const rows=storedBlocks.slice()
    if(index<0)rows.push(draft.block)
    else rows[index]=draft.block
    return withRouteContext(rows)
  },[storedBlocks,draft])
  const [showTimed,setShowTimed]=useState(false)
  const [zoom, setZoom] = useState(1)
  const [height, setHeight] = useState(0)
  const [weekHeadHeight, setWeekHeadHeight] = useState(0)
  const pixelDay = !compact && view === 'Day'
  const pixelHeader = !compact
  const weekMode = view==='Week'
  const DateButton = pixelHeader ? PixelButton : 'button'
  const hourHeight = Math.max(1,((height || 400) - (compact?21:16) - (weekMode?weekHeadHeight:0)) / (compact?24:visibleHours[zoom]))
  const zoomScroll = useRef<number | null>(null)
  const viewport = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = viewport.current
    if (!el) return
    const head = el.querySelector('.week-head')
    const measure = () => {
      setHeight(el.clientHeight)
      setWeekHeadHeight(head?.getBoundingClientRect().height ?? 0)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    if(head)observer.observe(head)
    return () => observer.disconnect()
  }, [compact,view])
  const anchoredDate = useRef('')
  const lastReveal = useRef<typeof savedPosition>(null)
  const dayScroll=useRef<{date:string;hour:number}|null>(null)
  useLayoutEffect(()=>{
    const saved=dayScroll.current
    const el=viewport.current
    if(!saved || saved.date!==date || !el || el.clientHeight!==height)return
    el.scrollTop=saved.hour*hourHeight
    dayScroll.current=null
  },[date,height,hourHeight])
  type Gesture={entry?:BlockAnchor['entry']; group?:Block[];plan?:Plan;block?:Block; edge?:string; at:number; x:number; y:number; element:HTMLElement}
  const dragging=useRef<Gesture|null>(null)
  const suppressClick=useRef(false)
  const [gesturePreview,setPreview]=useState<{start:number;end:number}|null>(null)
  function range(g:Gesture,to:number){
    if(!g.block)return {start:Math.min(g.at,to),end:Math.max(g.at,to)}
    const b=g.block,delta=to-g.at
    const start=Date.parse(b.startDate+'T'+b.startTime+'+09:00')/60000
    const end=Date.parse(b.endDate+'T'+b.endTime+'+09:00')/60000
    return {start:start+(g.edge==='end'?0:delta),end:end+(g.edge==='start'?0:delta)}
  }
  const groupDelta=gesturePreview && dragging.current?.block?(gesturePreview.start-Date.parse(dragging.current.block.startDate+'T'+dragging.current.block.startTime+'+09:00')/60000):0
  const movedIds=new Set(dragging.current?.group?.map(b=>b.id))
  const preview=dragging.current?.group || dragging.current?.plan?.kind==='deadline'?undefined:gesturePreview??(draft?undefined:selection)
  const [moveError,setMoveError] = useState('')
  function pointerMinute(day: string, axis: HTMLElement, y:number) {
    const minutesFromMidnight = (y - axis.getBoundingClientRect().top) * 60 / hourHeight
    const offset = Math.max(0, Math.min(1440, 15 * Math.round(minutesFromMidnight / 15)))
    return Date.parse(day+'T00:00:00+09:00')/60000 + offset
  }
  const [clock, setClock] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 60000)
    return () => window.clearInterval(timer)
  }, [])
  const now = seoulDateTime(clock)
  const segments = placeSegments(blocks, date)
  const firstStart = segments[0]?.startMinute
  // Keep a week of scrollable columns on either side of the seven visible days.
  const [weekStart,setWeekStart]=useState(()=>weekContaining(date))
  const before=Math.min(7,(Date.parse(weekStart)-firstDay)/dayMs)
  const after=Math.min(7,((lastDay-Date.parse(weekStart))/dayMs)-6)
  const visibleWeekEnd=shiftDate(weekStart,6)
  const isVisibleWeek=(day:string)=>day>=weekStart && day<=visibleWeekEnd
  const week=Array.from({length:before+7+after},(_,index)=>shiftDate(weekStart,index-before))
  const scrollTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
  useLayoutEffect(()=>{
    if(view!=='Week' || !viewport.current)return
    const el=viewport.current
    const center=()=>{
      clearTimeout(scrollTimer.current)
      const column=el.querySelector('.week-head button')?.getBoundingClientRect().width
      if(column)el.scrollLeft=column*before
    }
    center()
    const observer=new ResizeObserver(center)
    observer.observe(el)
    return ()=>{clearTimeout(scrollTimer.current);observer.disconnect()}
  },[view,weekStart,before])
  function settleWeek(el:HTMLDivElement){
    clearTimeout(scrollTimer.current)
    scrollTimer.current=setTimeout(()=>{
      const width=el.querySelector('.week-head button')?.getBoundingClientRect().width
      if(!width)return
      const days=Math.round(el.scrollLeft/width)-before
      if(days)setWeekStart(boundedWeekStart(weekStart,days))
      else if(Math.abs(el.scrollLeft-width*before)>1)el.scrollLeft=width*before
    },140)
  }
  const monthStart = `${date.slice(0, 7)}-01`
  const monthOffset = (new Date(`${monthStart}T00:00:00Z`).getUTCDay() + 6) % 7
  const monthEnd = new Date(`${monthStart}T00:00:00Z`)
  monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1, 0)
  const gridDays = Math.ceil((monthOffset + monthEnd.getUTCDate()) / 7) * 7
  const month = Array.from({ length: gridDays }, (_, index) => shiftDate(monthStart, index - monthOffset))

  const from=view==='Month'?month[0]:view==='Week'?week[0]:date
  const to=view==='Month'?month[month.length-1]:view==='Week'?week[week.length-1]:date
  const [metadata,setMetadata]=useState<CalendarDay[]>([])
  const [calendarError,setCalendarError]=useState(false)
  const [expandedDay,setExpandedDay]=useState<string|null>(null)
  const extraDay=date<from || date>to ? date : null
  useEffect(()=>{
    const controller=new AbortController()
    const read=(start:string,end:string):Promise<CalendarDay[]>=>blogRequest(token,'calendar?'+new URLSearchParams({from:start,to:end}),{signal:controller.signal}).then(r=>r.json())
    Promise.all([read(from,to),extraDay?read(extraDay,extraDay):[]]).then(groups=>groups.flat()).then(rows=>{if(!controller.signal.aborted){setMetadata(rows);setCalendarError(false)}})
      .catch(()=>{if(!controller.signal.aborted){setMetadata([]);setCalendarError(true)}})
    return ()=>controller.abort()
  },[from,to,extraDay,token,calendarRevision])
  const meta=new Map(metadata.map(row=>[row.day,row]))
  function star(day:string){return meta.get(day)?.starred && <span aria-label="별표 날짜">★</span>}

  useEffect(() => {
    if (view === 'Month' || !height) return
    if (viewport.current && zoomScroll.current !== null) {
      viewport.current.scrollTop = zoomScroll.current * hourHeight
      zoomScroll.current = null
    }
    if (savedPosition?.date === date && lastReveal.current !== savedPosition) {
      scrollToMinute(viewport.current, minutes(savedPosition.time), hourHeight)
      lastReveal.current = savedPosition
      anchoredDate.current = date
      return
    }
    if (anchoredDate.current === date || (date < now.date && loading)) return
    scrollToMinute(viewport.current, date === now.date ? minutes(now.time) : (date < now.date ? firstStart ?? 0 : 0), hourHeight)
    anchoredDate.current = date
  }, [date, now.date, now.time, firstStart, loading, savedPosition, hourHeight, view,height])

  const guardDay=view==='Day' && !compact && (!!navigationLocked || !!draft)
  const dayPager=view==='Day' && !compact
  useDaySwipe(viewport,dayPager,date,guardDay,()=>!!dragging.current,days=>stepDate(days))
  function changeDate(day: string) {
    if(guardDay)return
    setExpandedDay(null)
    onDate(day)
  }

  function stepDate(days: number) {
    if(view==='Week'){setWeekStart(boundedWeekStart(weekStart,days*7));return}
    const next = new Date(`${date}T00:00:00Z`)
    if (view === 'Month') {
      next.setUTCDate(1)
      next.setUTCMonth(next.getUTCMonth() + days)
    } else {
      const target=shiftDate(date,days)
      if(!compact && !guardDay && Date.parse(date)+days*dayMs>=firstDay && Date.parse(date)+days*dayMs<=lastDay){
        anchoredDate.current=target
        dayScroll.current={date:target,hour:(viewport.current?.scrollTop??0)/hourHeight}
      }
      next.setUTCDate(next.getUTCDate() + days)
    }
    const value = next.toISOString()
    if (/^\d{4}-/.test(value) && !value.startsWith('0000')) changeDate(value.slice(0, 10))
  }

  function plansFor(day:string) {
    return plans.filter(plan=>{
      if(!plan.day || day<plan.day) return false
      if(day===plan.day) return true
      if(plan.kind==='deadline' || !plan.draft?.endOffset) return false
      const last=shiftDate(plan.day,plan.draft.endOffset)
      return day<last || (day===last && plan.draft.endClock!=='00:00')
    })
  }
  function planHeight(plan:Plan,day:string) {
    const end=plan.end_time ?? plan.draft?.endClock
    if (!end || !plan.day || !plan.start_time) return undefined
    const last=shiftDate(plan.day,plan.draft?.endOffset??0)
    return Math.max(1,((day===last?minutes(end):1440)-(day===plan.day?minutes(plan.start_time):0))*hourHeight/60)
  }
  function planText(plan:Plan) {
    const active=liveFocus.find(s=>s.plan_id===plan.id && s.ended_ms===null)
    return [plan.kind==='deadline'?'마감':plan.draft?.allDay?'종일':'예정',plan.start_time?.slice(0,5),plan.title,active ? (active.marks.length%2?'측정 중':'일시정지') : '',plan.done?'(완료)':''].filter(Boolean).join(' ')
  }
  function untimed(day:string) {return plansFor(day).filter(p=>!p.start_time && (!pixelDay || p.kind!=='deadline') && (view!=='Week' || !p.draft?.allDay)).map(p=><button type="button" className="timeline-plan-day" data-kind={p.kind} key={p.id} disabled={previewPlan(p.id)} onClick={e=>onAdd({element:e.currentTarget,date:day,editPlan:p})}>{view==='Day' && <PixelIcon name={p.kind==='deadline'?'clock':'calendar'}/>}{planText(p)}</button>)}
  function beginGesture(e:React.PointerEvent<HTMLDivElement>){
    const day=e.currentTarget.dataset.day!
    if(e.button!==0 || e.pointerType==='touch')return
    const target=(e.target as HTMLElement).closest<HTMLElement>('.timeline__slot,[data-stay],[data-block],[data-plan]')
    if(!target)return
    const plan=storedPlans.find(p=>p.id===target.dataset.plan)
    const dayEditing=view==='Day' && !compact
    const edge=(e.target as HTMLElement).dataset.edge
    const stay=dayEditing && target.dataset.stay?dayPlaceIntervals(blocks,day).find(s=>s.blocks[0].id===target.dataset.stay):undefined
    const block=plan?planBlock(plan.kind==='deadline' && (dayEditing || weekMode)?{...plan,kind:'schedule'}:plan):stay?stay.blocks[0]:blocks.find(b=>b.id===target.dataset.block)
    let group=onMoveGroup && stay?visitMembers(blocks,stay.blocks[0]):undefined
    if(onMoveGroup && dayEditing && block && isTravelBlock(block) && !edge)group=[block,...blocks.filter(b=>b.duringRoute?.id===block.id)]
    if(dayEditing && navigationLocked)return
    const entry=(e.target as HTMLElement).closest<HTMLElement>('[data-entry]')?.dataset.entry as BlockAnchor['entry']
    if(target.dataset.draft==='true' || plan && !block)return
    if(block && (compact || block.id===draft?.block.id))return
    const grip=(e.target as HTMLElement).dataset.edge
    dragging.current={entry,group,plan,block,edge:grip,at:pointerMinute(day,e.currentTarget,e.clientY),x:e.clientX,y:e.clientY,element:target}
    suppressClick.current=false
    target.setPointerCapture(e.pointerId)
  }
  function renderAxis(day: string) {
    const segments = placeSegments(blocks, day)
    const dayPlans=plansFor(day)
    const timed=dayPlans.filter(p=>p.start_time)
    const schedules=(pixelDay || weekMode) ? timed.flatMap(plan=>{
      if(plan.kind==='deadline')return []
      const block=planBlock(plan)
      if(!block)return []
      return getTimelineSegments([block],day).map(segment=>({
        ...segment, plan, startMinute:minutes(segment.start), endMinute:minutes(segment.end),
      }))
    }) : []
    const weekRecords=weekMode ? [
      ...segments.filter(segment=>!isTravelBlock(segment.block)).map(segment=>({...segment,plan:undefined as Plan|undefined})),
      ...schedules.map(segment=>({...segment,lane:0})),
    ].sort((a,b)=>a.startMinute-b.startMinute || b.endMinute-a.endMinute) : []
    const weekEnds:number[]=[]
    for(const record of weekRecords){
      const lane=weekEnds.findIndex(end=>end<=record.startMinute)
      record.lane=lane < 0 ? weekEnds.length : lane
      weekEnds[record.lane]=Math.max(record.startMinute+1,record.endMinute)
    }
    const widths=weekWidths(weekRecords)
    // Close deadlines share the vertical scale but get separate horizontal hit targets.
    const weekDeadlines=weekMode ? timed.filter(plan=>plan.kind==='deadline').map(plan=>({
      plan, minute:plan.id===dragging.current?.plan?.id && gesturePreview
        ? minutes(seoulDateTime(new Date(gesturePreview.start*60000)).time) : minutes(plan.start_time!),
    })).sort((a,b)=>a.minute-b.minute) : []
    let deadlineLane=0
    const stays=weekMode?[]:dayPlaceIntervals(blocks,day)
    const routes=new Map(stays.filter(stay=>stay.route).map(stay=>[stay.blocks[0].id,stay]))
    const laneCount = Math.max(1, ...segments.map(segment => segment.lane + 1))
    return (
        <div className="timeline__axis" data-day={day}
          onPointerDown={beginGesture}
          onPointerMove={e=>{
            const g=dragging.current
            if(!g || Math.hypot(e.clientX-g.x,e.clientY-g.y)<4&&!suppressClick.current)return
            suppressClick.current=true
            const axis=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('.timeline__axis')
            if(axis)setPreview(range(g,pointerMinute(axis.dataset.day!,axis,e.clientY)))
          }}
          onPointerCancel={()=>{dragging.current=null;setPreview(null)}}
          onPointerUp={async e=>{
            const g=dragging.current
            dragging.current=null;setPreview(null)
            if(!g)return
            const axis=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('.timeline__axis')
            if(!axis)return
            const to=pointerMinute(axis.dataset.day!,axis,e.clientY)
            const r=range(g,to)
            if(!g.block){
              suppressClick.current=true
              const start=seoulDateTime(new Date(r.start*60000)),end=seoulDateTime(new Date(r.end*60000))
              onAdd({entry:g.entry,element:g.element,selection:{start:r.start,end:r.end===r.start?r.start+60:r.end},date:start.date,time:start.time,seed:r.start===r.end?undefined:{endDate:end.date,endTime:end.time}})
            }else if(suppressClick.current && to!==g.at && r.end>=r.start){
              setMoveError('')
              try{
                if(g.group && onMoveGroup){await onMoveGroup(g.group,to-g.at)}else if(g.plan){
                  const start=seoulDateTime(new Date(r.start*60000)),end=seoulDateTime(new Date(r.end*60000))
                  await onMovePlan(g.plan,{...g.block,startDate:start.date,startTime:start.time,endDate:end.date,endTime:end.time},g.element)
                }else await onMove(g.block,to-g.at,g.edge)
              }catch{setMoveError('변경을 저장하지 못했습니다. 원래 위치를 유지합니다.')}
            }
          }}
          onClickCapture={e=>{if(suppressClick.current){e.stopPropagation();suppressClick.current=false}}} style={{ height: 24 * hourHeight + 16, minWidth: view === 'Week' ? 0 : 232 + 26 * (laneCount - 1) }}>
          {Array.from({ length: 25 }, (_, hour) => (
            <div className="timeline__hour" key={hour} style={{ top: hour * hourHeight }}>
              {hour === 24 ? <span>{view!=='Week' && '24:00'}</span> : (
                <button type="button" className="timeline__slot"
                  style={{ height: hourHeight }}
                  aria-label={`${String(hour).padStart(2, '0')}:00에 Block 추가`}
                  onClick={event => {
                    const axis=event.currentTarget.closest<HTMLElement>('.timeline__axis')
                    const point=event.detail && axis?seoulDateTime(new Date(pointerMinute(day,axis,event.clientY)*60000)):null
                    const entry=(event.target as HTMLElement).closest<HTMLElement>('[data-entry]')?.dataset.entry as BlockAnchor['entry']
                    onAdd({element:event.currentTarget,entry,date:point?.date??day,time:point?.time??String(hour).padStart(2,'0')+':00'})
                  }}>

                  {view!=='Week' && String(hour).padStart(2, '0')+':00'}
                  {pixelDay && <i className="day-entry-zones" aria-hidden="true"><i/><i data-entry="travel"/><i data-entry="activity"/><i data-entry="deadline"/></i>}
                </button>
              )}
            </div>
          ))}
          {preview && (()=>{const zero=Date.parse(day+'T00:00+09:00')/60000,from=Math.max(0,preview.start-zero),to=Math.min(1440,preview.end-zero)
            return to>=from?<div className="time-preview" style={{top:from*hourHeight/60,height:Math.max(2,(to-from)*hourHeight/60)}}/>:null})()}
          {pixelDay && <DayDeadlineLayer plans={dayPlans.filter(p=>p.kind==='deadline').map(plan =>
              plan.id===dragging.current?.plan?.id && gesturePreview
                ? {...plan,start_time:seoulDateTime(new Date(gesturePreview.start*60000)).time} : plan)} date={day} today={now.date}
            hourHeight={hourHeight} viewport={viewport} draftLabel={draftLabel} isDraft={previewPlan} onEdit={onAdd}/>}
          {weekDeadlines.map(({plan,minute},index)=>{
            const previous=weekDeadlines[index-1]
            const next=weekDeadlines[index+1]
            const close=(other:typeof previous|undefined)=>!!other && Math.abs(other.minute-minute)*hourHeight/60<15
            deadlineLane=close(previous)?deadlineLane+1:0
            return <button key={plan.id} type="button" className="week-deadline" data-plan={plan.id}
              data-near={close(previous)||close(next)||undefined}
              data-draft={previewPlan(plan.id)||undefined} title={planText(plan)} aria-label={planText(plan)}
              style={{top:minute*hourHeight/60,'--deadline-lane':deadlineLane} as React.CSSProperties}
              onClick={event=>{if(!previewPlan(plan.id))onAdd({date:day,element:event.currentTarget,editPlan:plan})}}>
              <PixelIcon name="clock"/><time>{plan.start_time?.slice(0,5)}</time>
            </button>
          })}
          {!pixelDay && !weekMode && timed.map(p=><button type="button" key={p.id} className="timeline-plan-mark" title={planText(p)} data-plan={p.id}
            data-draft={previewPlan(p.id)||undefined}
            onClick={e=>{if(!previewPlan(p.id))onAdd({element:e.currentTarget,date:day,editPlan:p})}}
            style={{top:(p.day===day?minutes(p.start_time!):0)*hourHeight/60,
              height:p.kind==='deadline'?undefined:planHeight(p,day),backgroundColor:categoryColor(p.draft?.category)}}>
            {previewPlan(p.id)?draftLabel+' · ':''}{planText(p)}
            {!compact && p.kind!=='deadline' && <>{p.day===day && <i className="time-grip top" data-edge="start" title="시작 시각 조절"/>}
              {day===shiftDate(p.day!,p.draft?.endOffset??0) && <i className="time-grip bottom" data-edge="end" title="종료 시각 조절"/>}</>}
          </button>)}
          {day === now.date && <div className="now-line" style={{ top: minutes(now.time) / 60 * hourHeight }}><time>{now.time}</time></div>}
          <div className="timeline__marks">
            {weekRecords.map(segment=>{
              const {block,plan,lane}=segment
              const active=draft?.block.id===block.id ? draft : undefined
              return <ActivityBlock key={(plan?'plan:':'block:')+block.id} week segment={segment} hourHeight={hourHeight}
                unitStart={0} unitEnd={1440} inTray={false} lane={lane} laneCount={widths.get(block.id)??1}
                selected={selectedId===block.id} muted={!plan && highlights && !highlights.includes(block.id)}
                plan={plan} draft={active || (plan && previewPlan(plan.id) ? {planned:true,editing:!!draft?.editing} : undefined)}
                onSelect={element=>{
                  if (plan && !previewPlan(plan.id)) onAdd({date:day,element,editPlan:plan})
                  if (!plan && !active && !guardDay) onSelectWeekBlock(day, block)
                }}/>
            })}
            {liveFocus.map(session=><FocusMark key={session.id} session={session} day={day} hourHeight={hourHeight}/>)}
            {pixelDay && <DayPlaceTrays stays={stays} segments={segments.filter(segment=>!routes.has(segment.block.id))}
              schedules={schedules} movedIds={movedIds} groupDelta={groupDelta} hourHeight={hourHeight} selectedId={selectedId} draft={draft} highlights={highlights} onAdd={onAdd} date={day}/>}
            {!pixelDay && stays.filter(stay=>!stay.route).map(stay=>{
              const first=stay.blocks[0]
              const position={top:minutes(stay.start)*hourHeight/60,height:Math.max(2,(minutes(stay.end)-minutes(stay.start))*hourHeight/60)}
              const label=<PlaceLabel id={first.placeId} alias={first.place}/>
              return <div className="timeline__place-band" key={first.id} style={position}
                data-muted={highlights && !stay.blocks.some(b=>highlights.includes(b.id)) || undefined}>
                <button type="button" className="timeline__place-label" onClick={event=>{const target=stay.blocks.find(b=>b.id===selectedId)??first; if(target.id!==draft?.block.id)onAdd({date:day,block:target,element:event.currentTarget})}} data-split={stay.columns>1 || undefined}
                  style={{'--place-columns':stay.columns,'--place-lane':stay.lane,'--place-offset':'0px'} as React.CSSProperties}
                  title={stay.start+'–'+stay.end+(stay.conflict?' · 다른 장소와 시간이 겹칩니다':'')}>
                  {label}{stay.conflict && ' · 장소 충돌'}
                </button></div>
            })}
            {!weekMode && segments.map(segment => {
              const { block, lane, startMinute, endMinute, continuesBefore, continuesAfter } = segment
              const route=routes.get(block.id)
              if(pixelDay && !route)return null
              const segmentHeight=(endMinute-startMinute)*hourHeight/60
              const isDraft=block.id===draft?.block.id
              const info=[...(block.people??[]),...(block.menus??[]),...(block.amountKrw!=null?[String(block.amountKrw)+'원']:[])].join(' · ')
              const time = `${!continuesBefore && block.startAccuracy === 'estimated' ? '약 ' : ''}${segment.start}–${!continuesAfter && block.endAccuracy === 'estimated' ? '약 ' : ''}${segment.end}`
              return (
                <div data-muted={highlights && !highlights.includes(block.id) || undefined} className="timeline__record" key={block.id} style={{
                  top: (startMinute + (movedIds.has(block.id) ? groupDelta : 0)) / 60 * hourHeight, height: (endMinute - startMinute) / 60 * hourHeight,
                  '--week-lane':lane, '--week-lanes':widths?.get(block.id)??1,
                  '--lane-offset': `${lane * 18}px`,
                  '--place-columns': (route?.columns??1),
                  '--place-lane': (route?.lane??0),
                  '--place-offset': `${lane * 7}px`,
                } as React.CSSProperties}>
                  <button type="button" className={route?"timeline__place-label timeline__route":"timeline__block"} data-split={route && (route?.columns??1)>1||undefined} data-instant={startMinute === endMinute || undefined}
                    style={route?undefined:{ backgroundColor: categoryColor(block.category) }}
                    aria-pressed={selectedId === block.id}
                    data-route-density={pixelDay && route ? segmentHeight < 23 ? 'minimal' : segmentHeight < 48 ? 'compact' : 'regular' : undefined}
                    aria-description={pixelDay && route ? time : undefined}
                    data-block={block.id} data-draft={isDraft||undefined} title={[block.activityName,time,info].filter(Boolean).join(' · ')}
                    aria-label={route?undefined:`${block.activityName || block.place || "장소 기록"}, ${time}${continuesBefore ? ', 전날에서 이어짐' : ''}${continuesAfter ? ', 다음 날로 이어짐' : ''}`}
                    onClick={event => {if(!isDraft)onAdd({date:day,block,element:event.currentTarget})}}>
                    {!compact&&!continuesBefore&&<i className="time-grip top" data-edge="start" title="시작 시각 조절"/>}
                    {!compact&&!continuesAfter&&<i className="time-grip bottom" data-edge="end" title="종료 시각 조절"/>}
                    <span>{isDraft && !(pixelDay && route) && ((draft?.planned?'예정 ':'')+draftLabel+' · ')}{route?<TravelRoute block={block} timeline={pixelDay} duration={endMinute-startMinute}/>:block.activityName || '장소 기록'}{block.duringRoute && ' · 이동 중'}</span>
                    {!route && (endMinute - startMinute) / 60 * hourHeight >= 60 && info ? <small>{info}</small> : null}
                    {!(pixelDay && route) && segmentHeight >= 30 && <small>{continuesBefore && '← '}{time}{continuesAfter && ' →'}</small>}
                  </button>
                </div>
              )
            })}
          </div>
        </div>
    )
  }

  // One shared row per calendar week. Colliding ranges remain accessible in +N.
  type MonthRange={id:string;label:string;first:string;last:string;plan?:Plan}
  const bars:(MonthRange & {start:number;end:number})[]=[]
  const occupied=new Map<string,string>()
  const rangeIds=new Set<string>()
  const trips:MonthRange[]=archives.flatMap(a=>
    a.kind==='travel' && a.departure_date && a.end_date ? [{
      id:a.id,label:'여행 · '+a.title,first:a.departure_date,last:a.end_date
    }]:[])
  const ranges:MonthRange[]=[...trips]
  for(const plan of plans){
    if(!plan.day || plan.kind==='deadline' || !plan.draft?.allDay)continue
    rangeIds.add(plan.id)
    ranges.push({id:plan.id,label:planText(plan),first:plan.day,last:shiftDate(plan.day,plan.draft.endOffset??0),plan})
  }
  if(view==='Month'){
    ranges.sort((a,b)=>Number(previewPlan(b.id))-Number(previewPlan(a.id)) ||
      Number(!!a.plan)-Number(!!b.plan) || a.first.localeCompare(b.first) || a.id.localeCompare(b.id))
    for(const range of ranges){
      const {first,last}=range
      for(let row=0;row<month.length;row+=7){
        const dates=month.slice(row,row+7).filter(day=>day>=first && day<=last)
        if(!dates.length || dates.some(day=>occupied.has(day)))continue
        const start=month.indexOf(dates[0])
        bars.push({...range,start,end:start+dates.length-1})
        dates.forEach(day=>occupied.set(day,range.id))
      }
    }
  }
  function monthItems(day:string,summary=false){
    const title=meta.get(day)?.title
    return [
      ...(title&&!summary?[<button key="blog" title={title} onClick={()=>changeDate(day)}>Blog · {title}</button>]:[]),
      ...trips.filter(t=>!summary && t.first<=day && day<=t.last).map(t=>
        <button key={t.id} onClick={()=>onOpenTravel(t.id)}>{t.label}</button>),
      ...plansFor(day).filter(p=>(showTimed || !p.start_time || p.kind==='deadline') && (!summary || !rangeIds.has(p.id))).sort((a,b)=>(a.start_time??'').localeCompare(b.start_time??'') || a.title.localeCompare(b.title)).map(p=>
        <button key={p.id} data-month-kind={p.kind} title={planText(p)} disabled={previewPlan(p.id)} onClick={e=>onAdd({element:e.currentTarget,date:day,editPlan:p})}>{planText(p)}</button>)
    ]
  }

  return (
    <section data-deadline-column={pixelDay || undefined} className="timeline surface" data-period={view.toLowerCase()} aria-labelledby="timeline-title">
      <header className="timeline__header">
        <h2 id="timeline-title">{pixelHeader && <PixelIcon name="calendar" />}Timeline</h2>
        {pixelHeader ? <PixelSegmented label="Timeline 보기" values={['Day', 'Week', 'Month']} value={view} disabled={guardDay}
          onChange={mode => { setExpandedDay(null); anchoredDate.current = ''; if(mode==='Week')setWeekStart(weekContaining(date)); setView(mode) }} /> : !compact && <div role="group" aria-label="Timeline 보기">
          {(compact ? (['Day'] as const) : (['Day', 'Week', 'Month'] as const)).map(mode => (
            <button type="button" key={mode} aria-pressed={view === mode} onClick={() => {
              setExpandedDay(null)
              anchoredDate.current = ''
              if(mode==='Week' && view!=='Week')setWeekStart(weekContaining(date))
              setView(mode)
            }}>{mode}</button>
          ))}
        </div>}
        {/* Keep the control slot to prevent the view selector from shifting in Week. */}
        {pixelHeader ? <PixelButton className={weekMode ? 'timeline-add-placeholder' : undefined}
          disabled={weekMode} variant="primary" icon="add" onClick={event => onAdd({ element: event.currentTarget })}>Block 추가</PixelButton>
          : <button className={weekMode ? 'timeline-add-placeholder' : undefined} disabled={weekMode}
            type="button" onClick={event => onAdd({ element: event.currentTarget })}>+ Block 추가</button>}
      </header>
      <div className="timeline__dates">
        <DateButton type="button" disabled={guardDay} aria-label={view==='Week'?'이전 주':view==='Month'?'이전 달':'이전 날짜'} onClick={() => stepDate(-1)}>‹</DateButton>
        <span className={pixelHeader ? 'timeline-date-field' : 'timeline-date-native'} data-period-date={view.toLowerCase()}>
          {pixelHeader && <time dateTime={date} aria-hidden="true">{weekMode ? weekStart.replaceAll('-', '.')+' – '+shiftDate(weekStart,6).slice(5).replace('-', '.') : view==='Month' ? date.slice(0,7).replace('-', '.') : date.replaceAll('-', '.')}</time>}
          <input className={pixelHeader ? 'px-native-field' : undefined} aria-label="Timeline 날짜" disabled={guardDay} type="date" value={date}
            onInput={event => { if (/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(event.currentTarget.value)) {changeDate(event.currentTarget.value);if(view==='Week')setWeekStart(weekContaining(event.currentTarget.value))} }} />
        </span>
        {pixelHeader && view==='Day' && <span className="timeline-weekday">{weekday}</span>}
        {view==='Day' && star(date)}
        <DateButton type="button" disabled={guardDay} aria-label={view==='Week'?'다음 주':view==='Month'?'다음 달':'다음 날짜'} onClick={() => stepDate(1)}>›</DateButton>
        <DateButton type="button" disabled={guardDay} onClick={() => {
          if(view==='Week')setWeekStart(weekContaining(now.date))
          changeDate(now.date)
          if (date === now.date) scrollToMinute(viewport.current, minutes(now.time), hourHeight)
        }}>{weekMode?'이번 주':view==='Month'?'이번 달':'Today'}</DateButton>
        {view==='Month' && <DateButton type="button" aria-pressed={showTimed} onClick={()=>setShowTimed(v=>!v)}>전체 예정 보기</DateButton>}
        {view === 'Day' && segments.length > 0 && <details className="timeline__record-list">
          <summary aria-label="이 날짜의 기록 목록" title="이 날짜의 기록 목록">{pixelDay ? '···' : '이 날짜의 기록 목록'}</summary>
          <ul>{segments.map(({ block }) => (
            <li key={block.id}>
              <button type="button" onClick={event => {if(block.id!==draft?.block.id)onAdd({date,block,element:event.currentTarget})}}>
                {isTravelBlock(block)?<TravelRoute block={block}/>:block.activityName || <PlaceLabel id={block.placeId} alias={block.place}/>} · {originalTime(block)}
              </button>
            </li>
          ))}</ul>
        </details>}
        {!compact && view !== 'Month' && <div className="timeline__zoom" role="group" aria-label="시간축 확대·축소">
          <DateButton type="button" aria-pressed={zoom===0} onClick={()=>{zoomScroll.current=0;setZoom(0)}}>24시간</DateButton>
          {[-1, 1].map(delta => (
            <DateButton type="button" key={delta} aria-label={delta < 0 ? '시간축 축소' : '시간축 확대'}
              disabled={zoom + delta < 0 || zoom + delta >= visibleHours.length}
              onClick={() => {
                zoomScroll.current = (viewport.current?.scrollTop ?? 0) / hourHeight
                setZoom(zoom + delta)
              }}>{delta < 0 ? '−' : '+'}</DateButton>
          ))}
        </div>}
      </div>
      {loading && (pixelDay ? <PixelNotice kind="loading">Timeline을 불러오는 중…</PixelNotice> : <p role="status">Timeline을 불러오는 중…</p>)}
      {!loading && error && <p role="alert">{error} <button type="button" onClick={onRetry}>다시 불러오기</button></p>}
      {!loading && !error && view === 'Day' && segments.length === 0 && <p>선택한 날짜에 기록된 Block이 없어요.</p>}
      {calendarError && <small role="status">Blog 제목과 별표를 불러오지 못했어요.</small>}
      {moveError && (pixelDay ? <PixelNotice kind="error">{moveError}</PixelNotice> : <p role="alert">{moveError}</p>)}
      {view === 'Day' && <div className="day-untimed">{trips.filter(t=>t.first<=date && date<=t.last).map(t=><button key={t.id} className="day-trip-label" onClick={()=>onOpenTravel(t.id)}><PixelIcon name="move"/>{t.label}</button>)}{untimed(date)}</div>}
      {view === 'Day' && <div className="timeline__columns" aria-hidden="true"><span>시간</span><span>장소</span><span>활동</span>{pixelDay && <span>마감</span>}</div>}
      {view === 'Month' ? (
        <><div className="timeline__month" style={{gridTemplateRows:`auto repeat(${gridDays/7},minmax(6rem,1fr))`}}>
          {['월','화','수','목','금','토','일'].map(label=><strong className="month-weekday" key={label}>{label}</strong>)}
          {month.map((day,index)=>{
            const barId=occupied.get(day)
            const limit=barId?1:2
            const items=monthItems(day,true)
            const actual=getTimelineSegments(storedBlocks,day)
            const hidden=trips.filter(t=>t.first<=day && day<=t.last && t.id!==barId).length+plansFor(day).filter(p=>rangeIds.has(p.id) && p.id!==barId).length+Math.max(0,items.length-limit)
            return <div className="month-cell" key={day} data-selected={day===date} style={{gridRow:2+Math.floor(index/7),gridColumn:1+index%7}}>
              <button type="button" className="month-date" aria-label={day} data-outside={!day.startsWith(date.slice(0,7))}
                aria-pressed={day===date} aria-description={actual.length ? '실제 기록 있음' : undefined} onClick={()=>changeDate(day)}>
                <time dateTime={day}>{Number(day.slice(-2))}</time>{star(day)}
                {actual.length>0 && <LifeFlower {...lifeGardenPalette(actual)}/>}
              </button>
              <div className="month-items" data-overflow={hidden>0||undefined}>
                {items.slice(0,limit)}
                {hidden>0 && <button className="month-more" type="button" aria-label={day+' 항목 '+hidden+'개 더 보기'} aria-expanded={expandedDay===day}
                  onClick={()=>{onDate(day);setExpandedDay(expandedDay===day?null:day)}}>+{hidden}</button>}
              </div>
            </div>
          })}
          {bars.map(({id,label,plan,start,end,first,last})=><button key={id+month[start]} type="button"
            className="month-range" data-range-kind={plan ? 'plan' : 'travel'} title={first+' – '+last+' · '+label} disabled={previewPlan(id)}
            style={{gridRow:2+Math.floor(start/7),gridColumn:(start%7+1)+' / span '+(end-start+1)}}
            onClick={e=>{
              if(!plan){onOpenTravel(id);return}
              const rect=e.currentTarget.getBoundingClientRect()
              const offset=e.detail?Math.floor((e.clientX-rect.left)/rect.width*(end-start+1)):0
              onAdd({element:e.currentTarget,date:month[start+Math.max(0,Math.min(end-start,offset))],editPlan:plan})
            }}>{month[start]>first?'← ':''}{label}{month[end]<last?' →':''}</button>)}
        </div>{expandedDay===date && <section className="month-overflow" aria-label={date+' 전체 항목'}>
          <strong>{date}</strong><button onClick={()=>setExpandedDay(null)}>닫기</button>{monthItems(date)}</section>}</>
      ) : (
        <div className="timeline__viewport" data-day-pager={dayPager || undefined} data-locked={dayPager && guardDay || undefined} ref={viewport} onScroll={view==='Week'?e=>settleWeek(e.currentTarget):undefined} tabIndex={0} aria-label="24시간 시간축">
          {dayPager ? <div className="timeline__day-strip">
            {[-1,0,1].filter(offset=>{
              const time=Date.parse(date)+offset*dayMs
              return time>=firstDay && time<=lastDay
            }).map(offset=>{
              const day=shiftDate(date,offset)
              return <div key={day} data-active-day={offset===0 || undefined} inert={offset!==0}>{renderAxis(day)}</div>
            })}
          </div> : view === 'Day' ? renderAxis(date) : (
            <div className="timeline__week" style={{'--week-count':week.length} as React.CSSProperties}>
              <div className="week-head"><span/>
                {week.map(day=><button key={day} aria-label={day} inert={!isVisibleWeek(day)} aria-pressed={day===date} data-today={day===now.date||undefined} onClick={()=>changeDate(day)}>
                  <span className="week-day-name">{'일월화수목금토'[new Date(day+'T00:00Z').getUTCDay()]}</span>
                  <time dateTime={day}>{Number(day.slice(5,7))}.{Number(day.slice(-2))}</time>{star(day)}</button>)}
                <div className="week-ranges">{ranges.map(range=>{
                  const dates=week.filter(day=>day>=range.first && day<=range.last)
                  if(!dates.length)return null
                  return <button key={range.id} type="button" inert={!dates.some(isVisibleWeek)} disabled={previewPlan(range.id)}
                    title={range.first+' – '+range.last+' · '+range.label}
                    style={{gridColumn:(week.indexOf(dates[0])+2)+' / span '+dates.length}}
                    onClick={e=>{
                      if(!range.plan){onOpenTravel(range.id);return}
                      const rect=e.currentTarget.getBoundingClientRect()
                      const idx=e.detail?Math.floor((e.clientX-rect.left)*dates.length/rect.width):dates.indexOf(date)
                      onAdd({element:e.currentTarget,date:dates[Math.max(0,Math.min(idx,dates.length-1))],editPlan:range.plan})
                    }}>{range.label}</button>
                })}</div>
                <span/>{week.map(day=><div className="week-untimed" key={day} inert={!isVisibleWeek(day)}>{untimed(day)}</div>)}
              </div>
              <div className="week-clock" aria-label="공통 시간축">{Array.from({length:25},(_,h)=>
                <time key={h} style={{top:h*hourHeight}}>{String(h).padStart(2,'0')}:00</time>)}</div>
              {week.map(day=><section key={day} inert={!isVisibleWeek(day)} data-selected={day===date||undefined}>{renderAxis(day)}</section>)}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
