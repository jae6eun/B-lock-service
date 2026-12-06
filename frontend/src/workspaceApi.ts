import type {BlockInput} from './block'
export type PlanDraft = Partial<Pick<BlockInput,'placeId'|'place'|'activityName'|'activityType'|'memo'|'people'|'menus'|'amountKrw'|'category'|'startAccuracy'|'endAccuracy'|'details'>> & {allDay?:boolean; endOffset?:number; endClock?:string; archiveIds?:string[]; newArchives?:{kind:string;title:string}[]}
export type Plan = {
  series_id?:string|null
  occurrence_day?:string|null
  draft?:PlanDraft
  outcome?:'pending'|'later'|'skipped'|'recorded'
  id: string
  kind: 'schedule' | 'activity' | 'event' | 'deadline' | 'task'
  title: string
  day: string | null
  start_time: string | null
  end_time: string | null
  done: boolean
}

export type Archive = { genre?:string|null; publisher?:string|null; prior_pages?:number|null; rating?:number|null; short_review?:string|null; finished_year?:number|null; author?:string|null; total_pages?:number|null; reading_status?:'to_read'|'reading'|'paused'|'finished'|null; cover_image?:string|null; departure_date?:string|null; end_date?:string|null; group_id?: string | null; id: string; kind: 'collection' | 'reading' | 'travel'; title: string }
export type Link = { id: string; archive_id: string; block_id: string }
export type Note = {
  id: string; archive_id: string; title: string; content: string
  record_date?: string | null; anchor_link_id?: string | null; placement?: 'before' | 'after' | null
  placement_order?: number | null; placement_block_id?: string | null; display_at?: string | null
}
export type Workspace = { groups: { id: string; title: string }[]; plans: Plan[]; archives: Archive[]; links: Link[]; notes: Note[] }
export type Resource = keyof Workspace

export async function requestRows<T>(token: string, resource: Resource, signal: AbortSignal, method = 'GET', body?: object, id?: string, offset?: number, readingShelf=false): Promise<T[]> {
  const params=new URLSearchParams()
  if(offset)params.set('offset',String(offset))
  if(readingShelf)params.set('shelf','reading')
  const path=id?'/'+encodeURIComponent(id):params.size?'?'+params:''
  const response = await fetch(`/api/workspace/${resource}${path}`, {
    method, signal, cache: 'no-store',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  })
  if (!response.ok) {
    if (response.status === 401) throw new Error('다시 로그인하세요.')
    if (response.status === 400) throw new Error('입력값과 연결할 기록을 확인하세요.')
    if (response.status === 404) throw new Error('해당 기록을 찾을 수 없어요.')
    throw new Error('저장소에 연결하지 못했어요. 잠시 후 다시 시도하세요.')
  }
  return response.status === 204 ? [] : response.json()
}

export async function listRows<T>(token: string, resource: Resource, signal: AbortSignal, readingShelf=false) {
  const result: T[] = []
  for (let offset = 0; ; offset += 100) {
    const rows = await requestRows<T>(token, resource, signal, 'GET', undefined, undefined, offset,readingShelf)
    result.push(...rows)
    if (rows.length < 100) return result
  }
}
