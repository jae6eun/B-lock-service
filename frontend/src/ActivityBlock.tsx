import type { CSSProperties } from 'react'
import type { getTimelineSegments } from './block'
import type { Plan } from './workspaceApi'
import { PixelIcon } from './PixelIcon'
import { PixelKeycapFace } from './PixelKeycapFace'

export type ActivitySegment = ReturnType<typeof getTimelineSegments>[number] & { startMinute: number; endMinute: number }

const activityIcons: Record<string, string> = {
  독서: 'learning', 공부: 'learning', 프로젝트: 'work', 식사: 'meal',
  이동: 'move', 만남: 'relationships', 수면: 'sleep-rest', 운동: 'exercise',
}

export function ActivityBlock({ segment, hourHeight, unitStart, unitEnd, inTray, box, lane, laneCount, selected, muted, draft, plan, week=false, onSelect }: {
  segment: ActivitySegment
  hourHeight: number
  unitStart: number
  unitEnd: number
  inTray: boolean
  lane: number
  box?: {left:{fraction:number;px:number};right:{fraction:number;px:number}}
  laneCount: number

  selected: boolean
  muted?: boolean
  draft?: { planned: boolean; editing: boolean }
  plan?: Plan
  week?: boolean
  onSelect: (element: HTMLButtonElement) => void
}) {
  const toPixels = (minute: number) => minute / 60 * hourHeight
  const { block, startMinute, endMinute, continuesBefore, continuesAfter } = segment
  const height = toPixels(endMinute - startMinute)
  const shortFocus = height < 4 && block.sources?.some(source => source.focusedMs != null)
  const trayTop = inTray && height >= 30 ? (startMinute === unitStart ? 4 : 2) : 0
  const trayBottom = inTray && height >= 30 ? (endMinute === unitEnd ? 4 : 2) : 0
  const availableHeight = height - trayTop - trayBottom
  // Regular keeps room for the two text lines plus the frame and side face.
  const density = week ? (height < 15 || laneCount > 2 ? 'minimal' : 'compact') : height < 16 ? 'minimal' : availableHeight < 42 ? 'compact' : 'regular'
  const time = `${continuesBefore ? '← ' : block.startAccuracy === 'estimated' ? '약 ' : ''}${segment.start}–${!continuesAfter && block.endAccuracy === 'estimated' ? '약 ' : ''}${segment.end}${continuesAfter ? ' →' : ''}`
  const label = block.activityName || block.place || '장소 기록'
  const name = (draft ? draft.editing ? '수정 중 · ' : '입력 중 · ' : '') + label + (block.duringRoute ? ' · 이동 중' : '')
  const recessed = !!plan || !!draft && !draft.editing
  const status = plan ? plan.done ? '예정 · 완료' : '예정' : undefined
  const info = [...(block.people ?? []), ...(block.menus ?? []), ...(block.amountKrw != null ? [block.amountKrw + '원'] : [])].join(' · ')
  const namedCall = /(?:^|\s)(?:통화|전화)$/u.test(block.activityName.trim())
  const icon = activityIcons[block.activityType ?? ''] ?? (namedCall ? 'phone' : block.category)
  const placeHint = week && block.place && block.place !== label ? block.place : undefined
  return <button type="button" className="timeline__block day-keycap pixel-keycap-base"
    data-week-block={week || undefined} data-block={plan ? undefined : block.id} data-plan={plan?.id} data-category={block.category ?? 'other'} data-density={density}
    data-draft={!!draft || undefined} data-recessed={recessed || undefined} data-relief={recessed || density === 'regular' ? undefined : density === 'compact' ? 'low' : 'flat'} data-muted={muted || undefined}
    data-instant={startMinute === endMinute || undefined} data-short-focus={shortFocus || undefined}
    style={{ top: toPixels(startMinute - unitStart), height,
      '--keycap-top': `${trayTop}px`, '--keycap-bottom': `${trayBottom}px`,
      left: `${lane / laneCount * 100}%`, width: `${100 / laneCount}%`,
      ...(box && {left:`calc(${100*box.left.fraction}% + ${box.left.px}px)`,width:`calc(${100*(box.right.fraction-box.left.fraction)}% + ${box.right.px-box.left.px}px)`}) } as CSSProperties}
    data-lane-gap={lane < laneCount - 1 || undefined}
    aria-label={[status, name, time].filter(Boolean).join(', ')} title={[status, name, time, placeHint, info].filter(Boolean).join(' · ')} aria-pressed={selected || draft?.editing === true}
    onClick={event => onSelect(event.currentTarget)}>
    <PixelKeycapFace>
      <PixelIcon activity name={icon} />
      <span className="pixel-block-copy"><b>{name}</b><small>{time.replace('–', ' – ')}</small>
        {height >= 72 && info && <small>{info}</small>}</span>
      {status && <span className="pixel-block-status" aria-hidden="true">{status}</span>}
    </PixelKeycapFace>
    {!continuesBefore && <i className="time-grip top" data-edge="start" title="시작 시각 조절" />}
    {!continuesAfter && <i className="time-grip bottom" data-edge="end" title="종료 시각 조절" />}
  </button>
}
