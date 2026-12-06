import {combinedMemo} from './blockDetails'
import type { Block, BlockInput } from './block'

type ApiBlock = Pick<Block, 'placeId' | 'sources' | 'activityType' | 'archiveIds' | 'details' | 'category' | 'people' | 'menus' | 'amountKrw' | 'memo'> & {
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

export function seoulDateTime(value: string | Date) {
  const parts = seoulTime.formatToParts(typeof value === 'string' ? new Date(value) : value)
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value
  return { date: `${get('year')?.padStart(4, '0')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` }
}

function toBlock(row: ApiBlock): Block {
  const start = seoulDateTime(row.startsAt)
  const end = seoulDateTime(row.endsAt)
  return {
    sources: row.sources, activityType: row.activityType, details: row.details, archiveIds: row.archiveIds,
    category: row.category ?? null, people: row.people ?? null, menus: row.menus ?? null,
    amountKrw: row.amountKrw ?? null, memo: combinedMemo(row.memo,row.details),
    id: row.id, placeId:row.placeId, place: row.place ?? '', activityName: row.activityName ?? '',
    startDate: start.date, startTime: start.time, endDate: end.date, endTime: end.time,
    startAccuracy: row.startIsEstimated ? 'estimated' : 'exact',
    endAccuracy: row.endIsEstimated ? 'estimated' : 'exact',
  }
}

async function blockRequest<T>(token: string, signal: AbortSignal, query = '', body?: object, method = body ? 'POST' : 'GET'): Promise<T> {
  const response = await fetch(`/api/blocks${query}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
    signal,
    cache: 'no-store',
  })
  if (response.status === 401) throw new Error('로그인이 만료되었습니다. 다시 로그인하세요.')
  if (response.status === 403) throw new Error('Block에 접근할 권한이 없습니다.')
  if (response.status === 204) return undefined as T
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    if (typeof data?.error === 'string') throw new Error(data.error)
    if (response.status === 400 || response.status === 413) throw new Error('입력값을 확인하세요.')
    if (response.status === 404 && query.endsWith('/deletion') && response.headers.get('content-type')?.includes('text/html')) {
      throw new Error('현재 연결된 서버에 Block 삭제 기능이 배포되지 않았습니다.')
    }
    if (response.status === 404) throw new Error('Block을 찾을 수 없습니다.')
    throw new Error('서버 연결을 확인하세요.')
  }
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

export async function saveBlock(input: BlockInput, token: string, signal: AbortSignal, id?: string) {
  const { block } = await blockRequest<{ block: ApiBlock }>(token, signal, id ? `/${encodeURIComponent(id)}` : '', {
    context: input.context,
    category: input.category, people: input.people, menus: input.menus, memo: input.memo,
    ...(typeof input.amountKrw !== 'string' && { amountKrw: input.amountKrw }),
    place: input.place, placeId:input.placeId,
    activityName: input.activityName,
    startsAt: `${input.startDate}T${input.startTime}+09:00`,
    endsAt: `${input.endDate}T${input.endTime}+09:00`,
    startIsEstimated: input.startAccuracy === 'estimated',
    endIsEstimated: input.endAccuracy === 'estimated',
  }, id ? 'PATCH' : 'POST')
  return toBlock(block)
}

export async function changeDeletion(id:string,undo:boolean,token:string,signal:AbortSignal){
  const response=await blockRequest<{deadline:string}>(token,signal,'/'+encodeURIComponent(id)+'/deletion',{undo})
  const deadline=Date.parse(response?.deadline)
  if(!Number.isFinite(deadline))throw new Error('서버의 삭제 결과가 올바르지 않습니다. 기록을 다시 조회하세요.')
  return deadline
}

export function shiftBlock(block:Block,delta:number):Block{
  const shift=(day:string,time:string)=>seoulDateTime(new Date(Date.parse(day+'T'+time+'+09:00')+delta*60000))
  const start=shift(block.startDate,block.startTime),end=shift(block.endDate,block.endTime)
  return {...block,startDate:start.date,startTime:start.time,endDate:end.date,endTime:end.time}
}

export function moveBlockGroup(blocks:Block[],delta:number,token:string,signal:AbortSignal){
  const members=blocks.map(b=>({id:b.id,starts_at:b.startDate+'T'+b.startTime+'+09:00',ends_at:b.endDate+'T'+b.endTime+'+09:00'}))
  return blockRequest<void>(token,signal,'/move-group',{members,delta})
}
