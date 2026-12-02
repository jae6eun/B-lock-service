import type { Block, BlockInput } from './block'

type ApiBlock = {
  id: string
  place: string | null
  activityName: string | null
  startsAt: string
  endsAt: string
  startIsEstimated: boolean
  endIsEstimated: boolean
}

const seoulTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

function localTime(value: string) {
  const parts = seoulTime.formatToParts(new Date(value))
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value
  return { date: `${get('year')?.padStart(4, '0')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` }
}

function toBlock(row: ApiBlock): Block {
  const start = localTime(row.startsAt)
  const end = localTime(row.endsAt)
  return {
    id: row.id, place: row.place ?? '', activityName: row.activityName ?? '',
    startDate: start.date, startTime: start.time, endDate: end.date, endTime: end.time,
    startAccuracy: row.startIsEstimated ? 'estimated' : 'exact',
    endAccuracy: row.endIsEstimated ? 'estimated' : 'exact',
  }
}

async function blockRequest<T>(token: string, signal: AbortSignal, query = '', body?: object): Promise<T> {
  const response = await fetch(`/api/blocks${query}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
    signal,
    cache: 'no-store',
  })
  if (response.status === 401) throw new Error('로그인이 만료되었습니다. 다시 로그인하세요.')
  if (response.status === 403) throw new Error('Block에 접근할 권한이 없습니다.')
  if (response.status === 400 || response.status === 413) {
    const data = await response.json().catch(() => null)
    throw new Error(typeof data?.error === 'string' ? data.error : '입력값을 확인하세요.')
  }
  if (!response.ok) throw new Error('서버 연결을 확인하세요.')
  return response.json()
}

export async function loadBlocks(token: string, signal: AbortSignal) {
  const limit = 100
  const blocks = new Map<string, Block>()
  for (let offset = 0; ; offset += limit) {
    const page = await blockRequest<{ blocks: ApiBlock[] }>(token, signal, `?limit=${limit}&offset=${offset}`)
    for (const row of page.blocks) blocks.set(row.id, toBlock(row))
    if (page.blocks.length < limit) return [...blocks.values()]
  }
}

export async function saveBlock(input: BlockInput, token: string, signal: AbortSignal) {
  const { block } = await blockRequest<{ block: ApiBlock }>(token, signal, '', {
    place: input.place,
    activityName: input.activityName,
    startsAt: `${input.startDate}T${input.startTime}+09:00`,
    endsAt: `${input.endDate}T${input.endTime}+09:00`,
    startIsEstimated: input.startAccuracy === 'estimated',
    endIsEstimated: input.endAccuracy === 'estimated',
  })
  return toBlock(block)
}
