import {dayActivityLayout} from './dayActivityLayout'
import type { CSSProperties } from 'react'
import { ActivityBlock, type ActivitySegment } from './ActivityBlock'
import type { BlockAnchor } from './BlockPopover'
import type { Plan } from './workspaceApi'
import type { TimelineDraft } from './timelineDraft'
import type { dayPlaceIntervals } from './placeIntervals'
import { PixelIcon } from './PixelIcon'
import { PlaceLabel } from './PlaceLabel'

type Stay = ReturnType<typeof dayPlaceIntervals>[number]
type Segment = ActivitySegment & { plan?: Plan }
type Unit = { stay?: Stay; start: number; end: number; records: Segment[] }

function minute(clock: string) {
  const [hour, minutes] = clock.split(':').map(Number)
  return hour * 60 + minutes
}

// This is a drawing layout for the already computed stays and unplaced
// activities. It does not assign locations or alter the timeline intervals.
function columns<T extends { start: number; end: number }>(items: T[], width: (item: T) => number = () => 1) {
  const output: { item: T; lane: number; span: number; count: number }[] = []
  let ends: number[] = []
  let groupStart = 0
  let groupEnd = -1
  const finish = () => {
    for (let index = groupStart; index < output.length; index++) output[index].count = ends.length
    groupStart = output.length
    ends = []
    groupEnd = -1
  }
  for (const item of [...items].sort((a, b) => a.start - b.start)) {
    if (item.start >= groupEnd) finish()
    const span = width(item)
    let lane = 0
    while (ends.slice(lane, lane + span).some(end => end > item.start)) lane++
    const end = Math.max(item.end, item.start + 1)
    for (let index = lane; index < lane + span; index++) ends[index] = end
    groupEnd = Math.max(groupEnd, end)
    output.push({ item, lane, span, count: 1 })
  }
  finish()
  return output
}

export function DayPlaceTrays({ stays, segments, schedules = [], movedIds, groupDelta, hourHeight, selectedId, draft, highlights, onAdd, date }: {
  stays: Stay[]
  segments: ActivitySegment[]
  schedules?: (ActivitySegment & { plan: Plan })[]
  movedIds?: ReadonlySet<string>
  groupDelta?: number
  hourHeight: number
  selectedId?: string
  draft?: TimelineDraft | null
  highlights?: string[]
  onAdd: (anchor: BlockAnchor) => void
  date: string
}) {
  const byBlock = new Map(segments.map(segment => [segment.block.id, segment]))
  const assigned = new Set<string>()
  const units: Unit[] = stays.filter(stay => !stay.route).flatMap(stay => {
    const records = stay.blocks.flatMap(block => {
      const segment = byBlock.get(block.id)
      if (!segment) return []
      assigned.add(block.id)
      return [segment]
    })
    return records.length ? [{ stay, start: minute(stay.start), end: minute(stay.end), records }] : []
  })
  for (const segment of segments) {
    if (!assigned.has(segment.block.id)) units.push({ start: segment.startMinute, end: segment.endMinute, records: [segment] })
  }
  for (const segment of schedules) {
    units.push({ start: segment.startMinute, end: segment.endMinute, records: [segment] })
  }
  const toPixels = (value: number) => value * hourHeight / 60
  // Reserve a clickable lane for Focus records whose measured minute is visually too short.
  // The actual segment and tray keep their original start and end.
  const hitEnd = (segment: Segment) => segment.block.sources?.some(source => source.focusedMs != null)
    ? Math.max(segment.endMinute, segment.startMinute + 4 * 60 / hourHeight)
    : segment.endMinute
  // Give a shared tray space for its own simultaneous activities before placing it beside a plan.
  const layout = units.map(unit => {
    const activities = columns(unit.records.map(segment => ({ start: segment.startMinute, end: hitEnd(segment), segment })))
    const boxes=unit.stay && !unit.records.some(record=>hitEnd(record)>record.endMinute)
      ? dayActivityLayout(unit.records).boxes : undefined
    if(boxes){
      const order=new Map(Array.from(boxes.keys(),(id,index)=>[id,index]))
      activities.sort((a,b)=>(order.get(a.item.segment.block.id)??0)-(order.get(b.item.segment.block.id)??0))
    }
    return { ...unit, boxes, layoutEnd: Math.max(unit.end,...unit.records.map(hitEnd)), activities, span: Math.max(1, ...activities.map(activity => activity.count)) }
  })
  return <div className="day-tray-layer">{columns(layout.map(unit=>({ ...unit, end:unit.layoutEnd, visualEnd:unit.end })), unit => unit.span).map(({ item: unit, lane, count, span }) => {
    const { stay, start, visualEnd: end, records } = unit
    const plan = records[0].plan
    const hasPlace = stay || plan && (records[0].block.place || records[0].block.placeId)
    const first = records[0].block
    const target = records.find(record => record.block.id === selectedId)?.block ?? first
    const height = toPixels(end - start)
    const placeDensity = height >= 64 ? 'regular' : height >= 26 ? 'compact' : 'minimal'
    const placeTime = (stay?.start ?? records[0].start) + ' – ' + (stay?.end ?? records[0].end)
    const localPlace = first.place || '장소 정보'
    const position = { top: toPixels(start + (movedIds?.has(first.id) ? groupDelta ?? 0 : 0)), height, '--unit-lane': lane, '--unit-count': count, '--unit-span':span } as CSSProperties
    return <div key={stay ? stay.key + ':' + first.id : (plan ? 'plan:' : 'block:') + first.id} className="day-unit" style={position}
      data-tray={!!hasPlace || undefined} data-short-tray={height < 46 || undefined} data-place-density={hasPlace ? placeDensity : undefined} data-place-conflict={stay?.conflict || undefined}>
      {hasPlace && <>
        <div className="day-tray-frame" aria-hidden="true"
          data-muted={highlights && !records.some(record => highlights.includes(record.block.id)) || undefined} />
        <button type="button" className="day-tray-place" data-stay={stay ? first.id : undefined}
          aria-label={height < 14 ? localPlace + ' · ' + placeTime : undefined}
          title={localPlace + ' · ' + placeTime + (stay?.conflict ? ' · 다른 장소와 시간이 겹칩니다' : '')}
          onClick={event => { if (target.id !== draft?.block.id) onAdd({ date, ...(plan ? { editPlan: plan } : { block: target }), element: event.currentTarget }) }}>
          {placeDensity === 'regular' && <PixelIcon name="place" />}
          {height >= 14 ? <span className="tray-place-label">
            {first.placeId && height >= 34
              ? <PlaceLabel id={first.placeId} alias={first.place} tray />
              : <span className="tray-place-name">{localPlace}</span>}
            {placeDensity === 'regular' && <small className="tray-place-time">{placeTime}</small>}
          </span> : <span className="tray-place-marker" aria-hidden="true"/>}
        </button>
      </>}
      <div className="day-unit-activities">{unit.activities.map(({ item: { segment }, lane, count }) => {
        const block = segment.block
        const currentDraft = draft?.block.id === block.id ? draft : undefined
        return <ActivityBlock key={block.id} segment={segment} hourHeight={hourHeight} unitStart={start} unitEnd={end}
          box={unit.boxes?.get(block.id)} inTray={!!hasPlace} lane={lane} laneCount={count} selected={selectedId === block.id}
          muted={!plan && highlights && !highlights.includes(block.id)} draft={currentDraft} plan={plan}
          onSelect={element => { if (!currentDraft) onAdd({ date, ...(plan ? { editPlan: plan } : { block }), element }) }} />
      })}</div>
    </div>
  })}</div>
}
