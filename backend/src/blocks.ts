import { validPlaceId } from './places.ts'
import express from 'express'
import type { ErrorRequestHandler, Request, Response } from 'express'
import { requireUser } from './requireUser.ts'

export const blocks = express.Router()

const columns = 'id,user_id,activity_name,place_name,google_place_id,starts_at,ends_at,start_is_estimated,end_is_estimated,people,menus,amount_krw::text,memo,category,activity_type,details,archive_links(archive_id),block_sources(plan_id,session_id,focused_ms,snapshot)'
const inputFields = new Set([
  'activityName', 'place', 'placeId', 'startsAt', 'endsAt',
  'startIsEstimated', 'endIsEstimated', 'people', 'menus', 'amountKrw', 'memo', 'category', 'context',
])

const categories = new Set(['sleep-rest', 'daily', 'learning', 'work', 'relationships', 'self-care', 'gap', 'other'])

class InputError extends Error {}

function optionalText(value: unknown, field: string) {
  if (value == null) return null
  if (typeof value !== 'string' || value.includes('\0')) {
    throw new InputError(`${field}은(는) 문자열이어야 합니다.`)
  }
  return value.trim() ? value : null
}

function optionalNames(value: unknown, field: string): string[] | null {
  if (value == null) return null
  if (!Array.isArray(value)) throw new InputError(`${field}은(는) 문자열 배열이어야 합니다.`)
  return value.map(item => {
    const name = optionalText(item, field)
    if (name === null) throw new InputError(`${field}에 빈 항목을 넣을 수 없습니다.`)
    return name
  })
}

function minuteTimestamp(value: unknown, field: string) {
  const match = typeof value === 'string'
    ? /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::00(?:\.0{1,3})?)?(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(value)
    : null
  if (match && match[0] === value) {
    const local = new Date(`${match[1]}:00Z`)
    if (Number.isFinite(local.getTime()) && local.toISOString().slice(0, 16) === match[1] && !match[1].startsWith('0000-')) {
      const instant = new Date(`${match[1]}:00${match[2]}`)
      if (instant.getUTCFullYear() >= 1 && instant.getUTCFullYear() <= 9999) return instant.toISOString()
    }
  }
  throw new InputError(`${field}에 시간대가 포함된 유효한 분 단위 시각을 입력하세요.`)
}

function parseBlock(body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some(key => !inputFields.has(key))) {
    throw new InputError('Block 입력 항목만 JSON 객체로 보내세요.')
  }

  const input = body as Record<string, unknown>
  const activity = optionalText(input.activityName, '활동명')
  const place = optionalText(input.place, '장소')
  const placeId = input.placeId ?? null
  if (placeId !== null && !validPlaceId(placeId)) throw new InputError('장소 ID를 확인하세요.')
  if (!activity && !place && !placeId) throw new InputError('장소와 활동명 중 하나 이상 입력하세요.')

  const start = minuteTimestamp(input.startsAt, '시작')
  const end = minuteTimestamp(input.endsAt, '종료')
  if (Date.parse(end) < Date.parse(start)) throw new InputError('종료는 시작보다 빠를 수 없습니다.')
  if (typeof input.startIsEstimated !== 'boolean' || typeof input.endIsEstimated !== 'boolean') {
    throw new InputError('시작과 종료 각각의 추정 여부를 입력하세요.')
  }
  const amount = input.amountKrw ?? null
  if (amount !== null && (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 0)) {
    throw new InputError('금액은 0 이상의 안전한 정수여야 합니다.')
  }
  const category = input.category ?? null
  if (category !== null && (typeof category !== 'string' || !categories.has(category))) {
    throw new InputError('지원되는 카테고리를 선택하세요.')
  }
  return {
    category,
    activity_name: activity,
    place_name: place,
    google_place_id: placeId,
    starts_at: start,
    ends_at: end,
    start_is_estimated: input.startIsEstimated,
    end_is_estimated: input.endIsEstimated,
    people: optionalNames(input.people, '함께한 사람'),
    menus: optionalNames(input.menus, '메뉴'),
    amount_krw: amount,
    memo: optionalText(input.memo, '메모'),
  }
}

type BlockRow = Omit<ReturnType<typeof parseBlock>, 'amount_krw'> & {
  id: string
  activity_type?: string
  details?: Record<string,string>
  block_sources?: {session_id:string|null; plan_id:string|null; focused_ms:number|null; snapshot:Record<string,unknown>}[]
  archive_links?: { archive_id: string }[]
  user_id: string
  amount_krw: string | null
}

function toBlock(row: BlockRow) {
  const amountKrw = row.amount_krw === null ? null : Number(row.amount_krw)
  return {
    id: row.id,
    activityName: row.activity_name,
    place: row.place_name,
    ...(row.google_place_id && {placeId:row.google_place_id}),
    startsAt: new Date(row.starts_at).toISOString(),
    endsAt: new Date(row.ends_at).toISOString(),
    startIsEstimated: row.start_is_estimated,
    endIsEstimated: row.end_is_estimated,
    people: row.people,
    menus: row.menus,
    amountKrw: amountKrw === null || Number.isSafeInteger(amountKrw) ? amountKrw : row.amount_krw,
    memo: row.memo,
    category: row.category,
    ...(row.details && { activityType: row.activity_type, details: row.details, sources: row.block_sources?.map(source => ({sessionId:source.session_id,planId:source.plan_id??source.snapshot.plan??null,planTitle:source.snapshot.title,plannedDay:source.snapshot.day,plannedStart:source.snapshot.start_time,plannedEnd:source.snapshot.end_time,marks:source.snapshot.marks,endedMs:source.snapshot.endedMs,focusedMs:source.focused_ms})), archiveIds: row.archive_links?.map(link => link.archive_id) ?? [] }),
  }
}

function pageNumber(value: unknown, fallback: number, min: number, max: number) {
  if (value === undefined) return fallback
  if (typeof value === 'string' && /^\d+$/.test(value)) {
    const number = Number(value)
    if (Number.isSafeInteger(number) && number >= min && number <= max) return number
  }
  throw new InputError('조회 범위(limit 또는 offset)를 확인하세요.')
}

async function handleBlocks(request: Request, response: Response) {
  try {
    if (Object.keys(request.query).some(key => request.method !== 'GET' || (key !== 'limit' && key !== 'offset'))) {
      throw new InputError('지원하지 않는 조회 조건입니다.')
    }
    const creating = request.method === 'POST'
    const listing = request.method === 'GET'
    const updating = request.method === 'PATCH'
    const id = request.params.id
    if (!creating && !listing &&
        (typeof id !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))) {
      throw new InputError('Block ID 형식을 확인하세요.')
    }
    const body = creating || updating ? parseBlock(request.body) : undefined
    if (updating && body) {
      const input = request.body as Record<string, unknown>
      const optional = {
        google_place_id: 'placeId', people: 'people', menus: 'menus', amount_krw: 'amountKrw', memo: 'memo', category: 'category',
      } as const
      for (const key of Object.keys(optional) as (keyof typeof optional)[]) {
        if (!Object.hasOwn(input, optional[key])) Reflect.deleteProperty(body, key)
      }
    }
    const { userId, supabaseEndpoint, supabaseHeaders } = response.locals
    const context = body && request.body.context
    const rpc = context !== undefined && body !== undefined
    let payload: object | undefined = body
    if (rpc) {
      if (!context || typeof context !== 'object' || !Array.isArray(context.add) || !Array.isArray(context.remove) ||
          !Array.isArray(context.create) || !context.details || typeof context.details !== 'object' || Array.isArray(context.details) ||
          !Object.values(context.details).every(value => typeof value === 'string') ||
          ![...context.add, ...context.remove].every(value => typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) ||
          !context.create.every((item: { kind?: string; title?: string } | null) => item && ['collection','travel','reading'].includes(item.kind ?? '') && typeof item.title === 'string' && item.title.trim()) ||
          ![null,'독서','공부','프로젝트','식사','이동','만남','수면','운동'].includes(context.type)) throw new InputError('활동 유형과 연결 정보를 확인하세요.')
      for (const side of ['출발지 ID','도착지 ID']) {
        if (context.details[side] && !validPlaceId(context.details[side])) throw new InputError('이동 장소 ID를 확인하세요.')
      }
      const uuid = (value: unknown) => typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)
      if (context.creationKey !== undefined && !uuid(context.creationKey)) throw new InputError('생성 요청 키를 확인하세요.')
      if (context.source !== undefined) {
        const source = context.source
        const plan = source && uuid(source.plan) && Object.keys(source).length === 1
        const focus = source && uuid(source.session) && Number.isSafeInteger(source.focusedMs) &&
          source.focusedMs >= 0 && Object.keys(source).length === 2
        if (!plan && !focus) throw new InputError('계획이나 집중 측정 연결을 확인하세요.')
      }
      payload = { target: id ?? null, fields: { ...body, creation_key: context.creationKey, activity_type: context.type, details: context.details, source: context.source },
        additions: context.add, removals: context.remove, new_archives: context.create }
    }
    const endpoint = new URL(rpc ? '/rest/v1/rpc/save_block_context' : '/rest/v1/blocks', supabaseEndpoint)
    // PostgREST에서 금액을 문자열로 받아 큰 값이 JSON 파싱 중 반올림되는 것을 방지한다.
    endpoint.searchParams.set('select', columns)
    if (!creating && !rpc) {
      endpoint.searchParams.set('user_id', `eq.${userId}`)
      if (!listing) endpoint.searchParams.set('id', `eq.${id}`)
    }
    if (listing) {
      endpoint.searchParams.set('order', 'starts_at.asc,id.asc')
      endpoint.searchParams.set('limit', String(pageNumber(request.query.limit, 50, 1, 100)))
      endpoint.searchParams.set('offset', String(pageNumber(request.query.offset, 0, 0, 2147483647)))
    }

    const result = await fetch(endpoint, {
      method: rpc ? 'POST' : request.method,
      headers: listing ? supabaseHeaders : {
        ...supabaseHeaders,
        Prefer: 'return=representation',
        ...(body && { 'Content-Type': 'application/json' }),
      },
      body: payload && JSON.stringify(payload),
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    })
    if (result.status === 401 || result.status === 403) {
      response.status(result.status).json({ error: result.status === 401
        ? '다시 로그인하세요.' : 'Block에 접근할 권한이 없습니다.' })
      return
    }
    if (rpc && [400,409].includes(result.status)) throw new InputError('연결 대상 또는 입력값을 확인하세요.')
    if (!result.ok) throw new Error('Block 데이터 요청 실패')

    const rows: BlockRow[] = await result.json()
    if (!Array.isArray(rows) || (creating && rows.length !== 1) || (!listing && rows.length > 1) ||
        rows.some(row => row?.user_id !== userId)) {
      throw new Error('Block 응답 또는 소유자 불일치')
    }
    // RPC 응답의 관계 목록은 쓰기 전 상태일 수 있다. 커밋된 원본과 측정 연결을 함께 반환한다.
    if (rpc && context.source?.session && rows.length === 1) {
      const savedId = rows[0].id
      const readback = new URL('/rest/v1/blocks', supabaseEndpoint)
      readback.search = new URLSearchParams({ select: columns, id: 'eq.' + savedId, user_id: 'eq.' + userId }).toString()
      const confirmed = await fetch(readback, {
        headers: supabaseHeaders, redirect: 'error', signal: AbortSignal.timeout(5000),
      })
      if (!confirmed.ok) throw new Error('측정 기록 재조회 실패')
      const records: BlockRow[] = await confirmed.json()
      if (records.length !== 1 || records[0].id !== savedId || records[0].user_id !== userId ||
          !records[0].block_sources?.some(source => source.session_id === context.source.session)) {
        throw new Error('측정 연결을 확인할 수 없음')
      }
      rows[0] = records[0]
    }
    const mapped = rows.map(toBlock)
    if (listing) {
      response.json({ blocks: mapped })
    } else if (mapped.length === 0) {
      response.status(404).json({ error: 'Block을 찾을 수 없습니다.' })
    } else if (request.method === 'DELETE') {
      response.status(204).end()
    } else {
      response.status(creating ? 201 : 200).json({ block: mapped[0] })
    }
  } catch (error) {
    if (error instanceof InputError) {
      response.status(400).json({ error: error.message })
      return
    }
    response.status(503).json({ error: 'Block 처리 결과를 확인할 수 없습니다.' })
  }
}

const jsonError: ErrorRequestHandler = (error, _request, response, _next) => {
  if (error.type === 'entity.too.large') {
    response.status(413).json({ error: 'Block 요청이 너무 큽니다.' })
    return
  }
  response.status(error.status === 415 ? 415 : 400).json({ error: 'JSON 요청 본문을 확인하세요.' })
}

blocks.post('/move-group',requireUser,express.json({limit:'200kb'}),async(req:Request,res:Response)=>{
  const {members,delta}=req.body??{}
  if(!Array.isArray(members) || !members.length || members.length>1000 || !Number.isInteger(delta) || Math.abs(delta)>1440 ||
    members.some(row=>!row || typeof row.id!=='string' || typeof row.starts_at!=='string' || typeof row.ends_at!=='string')){
    res.sendStatus(400);return
  }
  const {supabaseEndpoint,supabaseHeaders}=res.locals
  try{
    const result=await fetch(new URL('/rest/v1/rpc/move_block_group',supabaseEndpoint),{
      method:'POST',headers:{...supabaseHeaders,'Content-Type':'application/json'},redirect:'error',
      body:JSON.stringify({members,delta_minutes:delta}),signal:AbortSignal.timeout(8000)})
    if(!result.ok){res.sendStatus(result.status===409?409:result.status===400?400:503);return}
    if(await result.json()!==members.length){res.sendStatus(503);return}
    res.sendStatus(204)
  }catch{res.sendStatus(503)}
},jsonError)

blocks.post('/:id/deletion', requireUser, express.json(), async (req:Request,res:Response)=>{
  const {id}=req.params
  const {undo}=req.body??{}
  if(typeof id!=='string'||!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)||typeof undo!=='boolean'){
    res.status(400).json({error:'삭제 요청 값을 확인하세요.'});return
  }
  const {supabaseEndpoint,supabaseHeaders}=res.locals
  res.set('Cache-Control','no-store')
  try{
    const result=await fetch(new URL('/rest/v1/rpc/block_deletion',supabaseEndpoint),{
      method:'POST',headers:{...supabaseHeaders,'Content-Type':'application/json'},redirect:'error',
      body:JSON.stringify({target:id,undo}),signal:AbortSignal.timeout(5000)})
    const payload=await result.json().catch(()=>null)
    if(!result.ok){
      if(payload?.code==='P0002'){res.status(404).json({error:'삭제할 Block을 찾을 수 없습니다.'});return}
      if(undo && payload?.code==='22023'){res.status(409).json({error:'삭제 실행 취소 시간이 지났거나 이미 복구됐습니다.'});return}
      if(result.status===401 || result.status===403){res.status(result.status).json({error:'삭제 권한을 확인하세요.'});return}
      if(payload?.code==='PGRST202' || payload?.code==='42883'){
        res.status(503).json({error:'서버의 Block 삭제 설정이 아직 적용되지 않았습니다.'});return
      }
      res.status(503).json({error:'Block 삭제 결과를 확인할 수 없습니다.'});return
    }
    if(typeof payload!=='string' || !Number.isFinite(Date.parse(payload))) throw Error('Invalid deletion deadline')
    res.json({deadline:payload})
  }catch{
    res.status(503).json({error:'Block 삭제 결과를 확인할 수 없습니다.'})
  }
},jsonError)
blocks.get('/', requireUser, handleBlocks)
blocks.post('/', requireUser, express.json(), handleBlocks, jsonError)

blocks.patch('/:id', requireUser, express.json(), handleBlocks, jsonError)
blocks.delete('/:id', requireUser, handleBlocks)
