import {cleanLogbookFiles} from './logbookFiles.ts'
import {validPlaceId} from './places.ts'
import express from 'express'
import { requireUser } from './requireUser.ts'

export const workspace = express.Router()

const idPattern = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const clock = /^([01]\d|2[0-3]):[0-5]\d$/
const resources = {
  groups: 'collection_groups',
  plans: 'planner_items',
  archives: 'archives',
  links: 'archive_links',
  notes: 'archive_notes',
} as const
type Resource = keyof typeof resources
class InvalidInput extends Error {}

function field(input: Record<string, unknown>, key: string, max: number) {
  const value = input[key]
  if (typeof value !== 'string' || !value.trim() || value.length > max || value.includes('\0')) throw new InvalidInput()
  return value.trim()
}

function uuid(input: Record<string, unknown>, key: string) {
  const value = field(input, key, 36)
  if (!idPattern.test(value)) throw new InvalidInput()
  return value
}

function travelDates(input:Record<string,unknown>){
  const start=input.departure_date, end=input.end_date
  if(start===null && end===null)return {departure_date:null,end_date:null}
  const valid=(s:unknown):s is string=>typeof s==='string' && /^(?!0000)\d{4}-\d{2}-\d{2}$/.test(s) &&
    Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s
  if(!valid(start)||!valid(end)||start>end)throw new InvalidInput()
  return {departure_date:start,end_date:end}
}

function readingFields(input:Record<string,unknown>){
  const result:Record<string,unknown>={}
  for(const key of ['author','genre','publisher','short_review']){
    if(key in input)result[key]=input[key]===null?null:field(input,key,key==='short_review'?300:160)
  }
  if(typeof result.short_review==='string' && /\p{Cc}/u.test(result.short_review))throw new InvalidInput()
  for(const [key,min,max] of [['total_pages',1,2147483647],['prior_pages',0,2147483647],['rating',1,5],['finished_year',1,9999]] as const){
    if(!(key in input))continue
    const value=input[key]
    if(value!==null && (typeof value!=='number'||!Number.isInteger(value)||value<min||value>max))throw new InvalidInput()
    result[key]=value
  }
  if(typeof result.prior_pages==='number' && typeof result.total_pages==='number' && result.prior_pages>result.total_pages)throw new InvalidInput()
  if ('reading_status' in input){
    if(input.reading_status!==null && (typeof input.reading_status!=='string'||!['to_read','reading','paused','finished'].includes(input.reading_status)))throw new InvalidInput()
    if(input.reading_status!=='finished'){
      if(input.finished_year!=null)throw new InvalidInput()
      result.finished_year=null
    }
    result.reading_status=input.reading_status
  }
  if ('cover_image' in input){
    const image=input.cover_image
    if(image!==null && (typeof image!=='string'||image.length>65536||!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/.test(image)))throw new InvalidInput()
    result.cover_image=image
  }
  return result
}

function validate(resource: Resource, raw: unknown, updating: boolean) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new InvalidInput()
  const input = raw as Record<string, unknown>
  let payload: Record<string, unknown>
  if (resource === 'plans') {
    const kind = field(input, 'kind', 12)
    const day = input.day ?? null
    const start = input.start_time ?? null
    const end = input.end_time ?? null
    if (!['schedule','activity', 'event', 'deadline', 'task'].includes(kind)) throw new InvalidInput()
    if (day !== null) {
      if (typeof day !== 'string' || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(day)) throw new InvalidInput()
      const date = new Date(day + 'T00:00:00Z')
      if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) throw new InvalidInput()
    }
    if ((!['schedule','task'].includes(kind) && day === null) ||
        (start !== null && (typeof start !== 'string' || !clock.test(start) || !day)) ||
        (end !== null && (typeof end !== 'string' || !clock.test(end) || typeof start !== 'string' || end < start)) ||
        (kind === 'activity' && (!start || !end)) || (kind === 'deadline' && end !== null)) throw new InvalidInput()
    payload = { kind, title: field(input, 'title', 160), day, start_time: start, end_time: end }
    if (input.draft !== undefined) {
      const draft = input.draft
      if (!draft || typeof draft!=='object' || Array.isArray(draft)) throw new InvalidInput()
      for (const [key,value] of Object.entries(draft)) {
        if(key==='allDay' && value===true && kind==='schedule' && day && start===null && end===null &&
            !Object.hasOwn(draft,'endClock') && Number.isSafeInteger((draft as Record<string,unknown>).endOffset) &&
            Date.parse(String(day))+Number((draft as Record<string,unknown>).endOffset)*86400000<=Date.parse('9999-12-31'))continue
        if (key==='placeId' && (value===null || validPlaceId(value))) continue
        if (['place','activityName','activityType','memo','category','startAccuracy','endAccuracy'].includes(key) && (value===null || typeof value==='string')) continue
        if (['menus','people'].includes(key) && (value===null || Array.isArray(value) && value.every(v=>typeof v==='string'))) continue
        if (key==='amountKrw' && (value===null || typeof value==='number' && Number.isSafeInteger(value) && value>=0)) continue
        if (key==='details' && value && typeof value==='object' && !Array.isArray(value) && Object.values(value).every(v=>typeof v==='string')) continue
        if (key==='endClock' && typeof value==='string' && clock.test(value)) continue
        if (key==='archiveIds' && Array.isArray(value) && value.every(v=>typeof v==='string' && idPattern.test(v))) continue
        if (key==='newArchives' && Array.isArray(value) && value.every(v=>v && ['reading','travel','collection'].includes(v.kind) && typeof v.title==='string' && v.title.trim())) continue
        if (key==='endOffset' && Number.isSafeInteger(value) && Number(value)>=0 && Number(value)<=3652058) continue
        throw new InvalidInput()
      }
      payload.draft=draft
    }
    if (input.outcome!==undefined) {
      if (!['pending','later','skipped','recorded'].includes(String(input.outcome))) throw new InvalidInput()
      payload.outcome=input.outcome
    }
    if (updating) {
      if (typeof input.done !== 'boolean') throw new InvalidInput()
      payload.done = input.done
    }
  } else if (resource === 'groups') {
    payload = { title: field(input, 'title', 160) }
  } else if (resource === 'archives' && updating) {
    if(input.kind==='reading')payload={kind:'reading',title:field(input,'title',160),...readingFields(input)}
    else payload = 'departure_date' in input || 'end_date' in input ? {...travelDates(input),...('title' in input && {title:field(input,'title',160)})} : 'title' in input ? {title:field(input,'title',160)} : { group_id: input.group_id === null ? null : uuid(input, 'group_id') }
  } else if (resource === 'archives') {
    const kind = field(input, 'kind', 12)
    if (!['collection', 'reading', 'travel'].includes(kind)) throw new InvalidInput()
    payload = { kind, title: field(input, 'title', 160) }
    if(kind==='reading')Object.assign(payload,readingFields(input))
    if(kind==='travel' && ('departure_date' in input || 'end_date' in input))Object.assign(payload,travelDates(input))
    if (input.group_id != null) {
      if (kind !== 'collection') throw new InvalidInput()
      payload.group_id = uuid(input, 'group_id')
    } else if (Object.hasOwn(input, 'group_id')) payload.group_id = null
  } else if (resource === 'links') {
    payload = { archive_id: uuid(input, 'archive_id'), block_id: uuid(input, 'block_id') }
  } else {
    payload = updating ? {} : { archive_id: uuid(input, 'archive_id') }
    if (!updating || 'title' in input) payload.title = field(input, 'title', 160)
    if (!updating || 'content' in input) payload.content = field(input, 'content', 20000)
    if ('record_date' in input) {
      const day = input.record_date
      if (day !== null && (typeof day !== 'string' || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(day) ||
          !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0,10) !== day)) throw new InvalidInput()
      payload.record_date = day
    }
    if ('anchor_link_id' in input || 'placement' in input) {
      if (input.placement !== 'before' && input.placement !== 'after') throw new InvalidInput()
      payload.anchor_link_id = uuid(input, 'anchor_link_id')
      payload.placement = input.placement
    }
    if (!Object.keys(payload).length) throw new InvalidInput()
  }
  if (Object.keys(input).some(key => !Object.hasOwn(payload, key))) throw new InvalidInput()
  return payload
}

workspace.use(requireUser, express.json({ limit: '100kb' }))
workspace.all(['/:resource', '/:resource/:id'], async (request, response) => {
  const { resource, id } = request.params
  const method = request.method
  if (typeof resource !== 'string' || !Object.hasOwn(resources, resource)) { response.sendStatus(404); return }
  const type = resource as Resource
  const getBook=method==='GET' && type==='archives' && !!id
  const list = method === 'GET' && !id
  const create = method === 'POST' && !id
  const update = method === 'PATCH' && (type === 'plans' || type === 'archives' || type === 'notes' || type === 'groups') && !!id
  const remove = method === 'DELETE' && !!id
  if (!list && !getBook && !create && !update && !remove) { response.sendStatus(405); return }
  try {
    if (id && (typeof id !== 'string' || !idPattern.test(id))) throw new InvalidInput()
    const { supabaseEndpoint, supabaseHeaders, userId } = response.locals
    const url = new URL(`/rest/v1/${resources[type]}`, supabaseEndpoint)
    const {rule,scope,removing,deadline,...planBody}=type==='plans' ? request.body ?? {} : {}
    const series=type==='plans' && create && rule!==undefined
    const scoped=type==='plans' && update && scope!==undefined
    if (rule!==undefined && !series || scope!==undefined && !scoped || removing!==undefined && (!scoped || typeof removing!=='boolean')) throw new InvalidInput()
    let payload = create || update ? validate(type,type==='plans'?planBody:request.body,update) : undefined
    const paired=deadline!==undefined
    if(paired && (!create || payload?.kind!=='schedule' || !payload.day))throw new InvalidInput()
    const due=paired?validate('plans',deadline,false):undefined
    if(due && due.kind!=='deadline')throw new InvalidInput()
    if (series) {
      if (!rule || !['daily','weekly','monthly','yearly'].includes(rule.frequency) || !payload?.day ||
          rule.interval!==undefined && (!Number.isInteger(rule.interval) || rule.interval<1 || rule.interval>100) ||
          !Array.isArray(rule.weekdays) || !rule.weekdays.every((v:unknown)=>Number.isInteger(v) && Number(v)>=1 && Number(v)<=7) ||
          (!rule.count && !rule.until) || rule.count!=null && (!Number.isInteger(rule.count)||rule.count<1||rule.count>1000) ||
          rule.until!=null && (typeof rule.until!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(rule.until)||rule.until<String(payload.day))) throw new InvalidInput()
      payload={item:payload,rule}
      url.pathname='/rest/v1/rpc/create_plan_series'
    }
    if(paired){
      payload={item:series?payload?.item:payload,due,recurrence:rule??null}
      url.pathname='/rest/v1/rpc/create_schedule_with_deadline'
    }
    if (scoped) {
      if (!['one','future','all'].includes(scope)) throw new InvalidInput()
      payload={target:id,scope,patch:payload,removing:removing??false}
      url.pathname='/rest/v1/rpc/change_plan_scope'
    }
    if (!create && !scoped) url.searchParams.set('user_id', `eq.${userId}`)
    if (getBook)url.searchParams.set('kind','eq.reading')
    const readingShelf=list && type==='archives' && request.query.shelf==='reading'
    if(readingShelf)url.searchParams.set('kind','eq.reading')
    if (list && type==='archives' && !readingShelf)url.searchParams.set('select','id,user_id,kind,title,group_id,departure_date,end_date,author,total_pages,reading_status,genre,publisher,prior_pages,rating,short_review,finished_year')
    if (update && type === 'archives'){
      const reading=payload?.kind==='reading'
      url.searchParams.set('kind',reading?'eq.reading':payload && 'departure_date' in payload?'eq.travel':'eq.collection')
      if(reading)delete payload!.kind
    }
    if (id && !scoped) url.searchParams.set('id', `eq.${id}`)
    const offset = request.query.offset ?? '0'
    if (Object.keys(request.query).some(key => !list || key !== 'offset' && !(readingShelf && key==='shelf')) ||
        typeof offset !== 'string' || !/^\d{1,9}$/.test(offset)) throw new InvalidInput()
    if (list) {
      url.searchParams.set('order', 'id.asc')
      url.searchParams.set('limit', '100')
      url.searchParams.set('offset', offset)
    }
    if(remove && type==='archives' && typeof id==='string')await cleanLogbookFiles(response,id)
    const result = await fetch(url, {
      method:scoped?'POST':method, redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { ...supabaseHeaders, Prefer: 'return=representation', 'Content-Type': 'application/json' },
      body: payload && JSON.stringify(payload),
    })
    if ([400, 409].includes(result.status)) throw new InvalidInput()
    if ([401, 403].includes(result.status)) { response.sendStatus(result.status); return }
    if (!result.ok) throw new Error('Request failed')
    const rows: Record<string, unknown>[] = await result.json()
    if (!Array.isArray(rows) || rows.some(row => row.user_id !== userId) || (!list && !series && !paired && rows.length > 1)) {
      throw new Error('Invalid storage response')
    }
    if (!list && rows.length === 0) { response.sendStatus(404); return }
    if (remove) { response.status(204).end(); return }
    response.status(create ? 201 : 200).json(rows.map(({ user_id: _owner, ...row }) => row))
  } catch (error) {
    response.status(error instanceof InvalidInput ? 400 : 503).json({
      error: error instanceof InvalidInput ? '입력 또는 연결할 기록을 확인하세요.' : '저장소 연결을 확인하세요.',
    })
  }
})

workspace.use(((error, _request, response, _next) => {
  response.status(error.type === 'entity.too.large' ? 413 : 400).json({ error: '요청 본문을 확인하세요.' })
}) satisfies express.ErrorRequestHandler)
