// 한국 날짜와 시각으로 표현하는 폼·Timeline 타입입니다.
import type { Category } from './categories'

export type TimeAccuracy = 'exact' | 'estimated'

export type BlockInput = {
  sources?: {sessionId?:string|null;planId?:string|null;marks?:number[];endedMs?:number;planTitle?:string;plannedDay?:string;plannedStart?:string;plannedEnd?:string;focusedMs?:number}[]
  activityType?: string | null
  details?: Record<string,string>
  archiveIds?: string[]
  context?: { creationKey?:string; source?: {plan:string} | {session:string;focusedMs:number}; type: string | null; details: Record<string,string>; add: string[]; remove: string[]; create: {kind:string; title:string}[] }
  category: Category | null
  people: string[] | null
  menus: string[] | null
  amountKrw: number | string | null
  memo: string | null
  placeId?: string | null
  place: string
  activityName: string
  startDate: string
  startTime: string
  startAccuracy: TimeAccuracy
  endDate: string
  endTime: string
  endAccuracy: TimeAccuracy
}

export type Block = BlockInput & { id: string; duringRoute?: Block }

export type TimelineSegment = {
  block: Block
  date: string
  start: string
  end: string
  continuesBefore: boolean
  continuesAfter: boolean
}

export function getTimelineSegments(blocks: Block[], day?: string): TimelineSegment[] {
  const segments: TimelineSegment[] = []
  for (const block of blocks) {
    if (day && (day < block.startDate || day > block.endDate)) continue
    let date = day ?? block.startDate
    while (date <= block.endDate) {
      // 종료가 자정이면 다음 날에는 표시할 시간 구간이 없습니다.
      if (date === block.endDate && date !== block.startDate && block.endTime === '00:00') break
      segments.push({
        block,
        date,
        start: date === block.startDate ? block.startTime : '00:00',
        end: date === block.endDate ? block.endTime : '24:00',
        continuesBefore: date !== block.startDate,
        continuesAfter: date !== block.endDate,
      })
      if (day || date === block.endDate) break
      // UTC는 날짜를 하루 증가시키는 계산에만 사용합니다. 입력 시각은 한국 시간 그대로 둡니다.
      const next = new Date(`${date}T00:00:00Z`)
      next.setUTCDate(next.getUTCDate() + 1)
      date = next.toISOString().slice(0, 10)
    }
  }
  return segments.sort((a, b) => `${a.date}T${a.start}`.localeCompare(`${b.date}T${b.start}`))
}

export const clockPattern = '(?:[01][0-9]|2[0-3]):[0-5][0-9]'
const clockValue = new RegExp('^'+clockPattern+'$')

export function isClockValue(value: string) {
  return clockValue.test(value)
}
