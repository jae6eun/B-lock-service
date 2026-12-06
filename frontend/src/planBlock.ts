import type {Block,BlockInput} from './block'
import type {Plan} from './workspaceApi'

export type PlanScope='one'|'future'|'all'

export function planBlock(plan:Plan):Block | undefined {
  if(!plan.day || plan.kind==='deadline')return
  const d=plan.draft
  const start=plan.start_time?.slice(0,5)??''
  return {id:plan.id, startDate:plan.day,startTime:start,
    endDate:new Date(Date.parse(plan.day)+(d?.endOffset??0)*86400000).toISOString().slice(0,10),
    endTime:plan.end_time?.slice(0,5)??d?.endClock??start,
    startAccuracy:d?.startAccuracy??'exact',endAccuracy:d?.endAccuracy??'exact',
    activityName:d?.activityName==='' && (d.place || d.placeId)?'':plan.title,place:d?.place??'',placeId:d?.placeId,
    category:d?.category??null,people:d?.people??null,menus:d?.menus??null,
    amountKrw:d?.amountKrw??null,memo:d?.memo??null,archiveIds:d?.archiveIds,
    details:d?.details,activityType:d?.activityType}
}

export function changesSchedule(plan:Plan,input:BlockInput){
  const original=planBlock(plan)
  return original && (original.activityName!==input.activityName || original.place!==input.place ||
    (original.placeId??null)!==(input.placeId??null) || original.startDate!==input.startDate ||
    original.startTime!==input.startTime || original.endDate!==input.endDate || original.endTime!==input.endTime)
}

export function planPayload(input:BlockInput,plan?:Plan,allDay=false){
  const {activityName,place,placeId,category,people,menus,amountKrw,memo,startAccuracy,endAccuracy}=input
  const endOffset=(Date.parse(input.endDate)-Date.parse(input.startDate))/86400000
  const context=input.context
  const ids=new Set(plan?.draft?.archiveIds)
  context?.remove.forEach(id=>ids.delete(id))
  context?.add.forEach(id=>ids.add(id))
  const openEnd=plan && !plan.end_time && !plan.draft?.endClock && !endOffset && input.endTime===input.startTime
  const kind=allDay?'schedule':plan?.kind==='activity' && (endOffset || openEnd)?'schedule':plan?.kind??'schedule'
  return {kind,title:activityName||place||'장소 기록',day:input.startDate,start_time:allDay?null:input.startTime||null,
    end_time:allDay||endOffset||openEnd?null:input.endTime||null,...(plan && {done:plan.done}),
    draft:{...plan?.draft,activityName,place,placeId,category,people,menus,amountKrw,memo,startAccuracy,endAccuracy,endOffset,
      allDay:allDay||undefined,endClock:openEnd||allDay?undefined:input.endTime||undefined,activityType:context?.type??input.activityType,
      details:context?.details??input.details,archiveIds:[...ids],newArchives:context?.create??plan?.draft?.newArchives??[]}}
}
