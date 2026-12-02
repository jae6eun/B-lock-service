import express from 'express'
import type { ErrorRequestHandler, Request, Response } from 'express'
import { requireUser } from './requireUser.ts'

export const blocks = express.Router()

const columns = 'id,user_id,activity_name,place_name,starts_at,ends_at,start_is_estimated,end_is_estimated,people,menus,amount_krw::text,memo'
const inputFields = new Set([
  'activityName', 'place', 'startsAt', 'endsAt',
  'startIsEstimated', 'endIsEstimated', 'people', 'menus', 'amountKrw', 'memo',
])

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
  if (!activity && !place) throw new InputError('장소와 활동명 중 하나 이상 입력하세요.')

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
  return {
    activity_name: activity,
    place_name: place,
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
  user_id: string
  amount_krw: string | null
}

function toBlock(row: BlockRow) {
  const amountKrw = row.amount_krw === null ? null : Number(row.amount_krw)
  return {
    id: row.id,
    activityName: row.activity_name,
    place: row.place_name,
    startsAt: new Date(row.starts_at).toISOString(),
    endsAt: new Date(row.ends_at).toISOString(),
    startIsEstimated: row.start_is_estimated,
    endIsEstimated: row.end_is_estimated,
    people: row.people,
    menus: row.menus,
    amountKrw: amountKrw === null || Number.isSafeInteger(amountKrw) ? amountKrw : row.amount_krw,
    memo: row.memo,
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
    const body = creating ? parseBlock(request.body) : undefined
    const { userId, supabaseEndpoint, supabaseHeaders } = response.locals
    const endpoint = new URL('/rest/v1/blocks', supabaseEndpoint)
    // PostgREST에서 금액을 문자열로 받아 큰 값이 JSON 파싱 중 반올림되는 것을 방지한다.
    endpoint.searchParams.set('select', columns)
    if (!creating) {
      endpoint.searchParams.set('user_id', `eq.${userId}`)
      endpoint.searchParams.set('order', 'starts_at.asc,id.asc')
      endpoint.searchParams.set('limit', String(pageNumber(request.query.limit, 50, 1, 100)))
      endpoint.searchParams.set('offset', String(pageNumber(request.query.offset, 0, 0, 2147483647)))
    }

    const result = await fetch(endpoint, {
      method: creating ? 'POST' : 'GET',
      headers: creating
        ? { ...supabaseHeaders, 'Content-Type': 'application/json', Prefer: 'return=representation' }
        : supabaseHeaders,
      body: body && JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    })
    if (result.status === 401 || result.status === 403) {
      response.status(result.status).json({ error: result.status === 401
        ? '다시 로그인하세요.' : 'Block에 접근할 권한이 없습니다.' })
      return
    }
    if (!result.ok) throw new Error('Block 데이터 요청 실패')

    const rows: BlockRow[] = await result.json()
    if (!Array.isArray(rows) || (creating && rows.length !== 1) ||
        rows.some(row => row?.user_id !== userId)) {
      throw new Error('Block 응답 또는 소유자 불일치')
    }
    const mapped = rows.map(toBlock)
    response.status(creating ? 201 : 200).json(creating ? { block: mapped[0] } : { blocks: mapped })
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

blocks.get('/', requireUser, handleBlocks)
blocks.post('/', requireUser, express.json(), handleBlocks, jsonError)
