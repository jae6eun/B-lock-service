import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, RefObject } from 'react'
import type { BlockAnchor } from './BlockPopover'
import type { Plan } from './workspaceApi'

const defaultFlagHeight = 34
const flagGap = 6

export function DayDeadlineLayer({ plans, date, today, hourHeight, viewport, draftLabel, isDraft, onEdit }: {
  plans: Plan[]
  date: string
  today: string
  hourHeight: number
  viewport: RefObject<HTMLDivElement | null>
  draftLabel: string
  isDraft: (id: string) => boolean
  onEdit: (anchor: BlockAnchor) => void
}) {
  const flags = useRef<HTMLDivElement>(null)
  const [heights, setHeights] = useState<Record<string, number>>({})
  const [visible, setVisible] = useState({ top: 0, height: 0 })
  useEffect(() => {
    const scroller = viewport.current
    if (!scroller) return
    const update = () => setVisible(current => {
      const top = scroller.scrollTop
      const height = scroller.clientHeight
      return current.top === top && current.height === height ? current : { top, height }
    })
    const observer = new ResizeObserver(update)
    observer.observe(scroller)
    scroller.addEventListener('scroll', update, { passive: true })
    update()
    return () => {
      scroller.removeEventListener('scroll', update)
      observer.disconnect()
    }
  }, [viewport, date])

  useEffect(() => {
    const rows = flags.current?.querySelectorAll<HTMLElement>('[data-flag-id]')
    if (!rows) return
    const observer = new ResizeObserver(entries => setHeights(current => {
      const next = { ...current }
      let changed = false
      for (const { target, contentRect } of entries) {
        const id = (target as HTMLElement).dataset.flagId!
        const height = Math.ceil(contentRect.height)
        if (height && next[id] !== height) {
          next[id] = height
          changed = true
        }
      }
      return changed ? next : current
    }))
    rows.forEach(row => observer.observe(row))
    return () => observer.disconnect()
  }, [plans])

  if (!plans.length) return null
  const endOfDay = hourHeight * 24
  const dateLabel = today === date ? '오늘까지' : Number(date.slice(5,7)) + '월 ' + Number(date.slice(8)) + '일까지'
  const tracks = plans.map(plan => {
    const time = plan.start_time?.slice(0,5)
    const [hours, minutes] = time?.split(':').map(Number) ?? [24, 0]
    return { plan, time, minute: hours * 60 + minutes }
  }).sort((a,b) => b.minute - a.minute || a.plan.id.localeCompare(b.plan.id))

  const top = visible.top + flagGap
  const bottom = Math.min(endOfDay + 16, visible.top + (visible.height || endOfDay))
  const placements = new Map<string, number>()
  let firstTimedTop = top
  for (const { plan, time } of tracks) {
    if (time) continue
    placements.set(plan.id, firstTimedTop)
    firstTimedTop += (heights[plan.id] ?? defaultFlagHeight) + flagGap
  }

  // Only the flags move. Near deadlines stack above their beams when there is room.
  const timed = tracks.flatMap(({ plan, time, minute }) => {
    const end = minute * hourHeight / 60
    return time && end >= visible.top ? [{ id: plan.id, end, height: heights[plan.id] ?? defaultFlagHeight }] : []
  })
  let nextTop = bottom + flagGap
  for (const { id, end, height } of timed) {
    const position = Math.min(end, nextTop) - height - flagGap
    placements.set(id, position)
    nextTop = position
  }
  for (const { id, height } of [...timed].reverse()) {
    const position = Math.max(placements.get(id)!, firstTimedTop)
    placements.set(id, position)
    firstTimedTop = position + height + flagGap
  }

  return <>
    <div className="day-deadlines deadline-lines" aria-hidden="true">
      {tracks.map(({ plan, minute, time }, index) => {
        const end = minute * hourHeight / 60
        const right = 4 + index % 6 * 3
        return <div className="deadline-track" key={plan.id} data-deadline-track={plan.id} data-end-minute={minute}
          aria-hidden="true" data-timed={!!time || undefined} style={{ '--deadline-rail': right+'px', '--deadline-end': end+'px' } as CSSProperties}>
          <span className="deadline-pole"/>
          {time && (!tracks[index - 1]?.time || tracks[index - 1].minute !== minute) && <span className="deadline-beam"/>}
        </div>
      })}
    </div>
    <div className="day-deadlines" ref={flags}>
      {tracks.map(({ plan, time }) => {
        const pending = isDraft(plan.id)
        const title = (pending ? draftLabel+' · ' : '') + plan.title + (plan.done ? ' (완료)' : '')
        const label = time ? time+' '+title : title
        const position = placements.get(plan.id)
        return <div className="deadline-flag-row" key={plan.id} data-flag-id={plan.id}
          hidden={position === undefined} style={{ top: position }}>
          <button type="button" className="deadline-flag" data-deadline={plan.id} data-plan={time && !pending ? plan.id : undefined}
            title={time ? label : title+' · '+dateLabel} data-draft={pending || undefined}
            aria-disabled={pending || undefined} onClick={event => {
              if (!pending) onEdit({ element: event.currentTarget, date, editPlan: plan })
            }}>
            {time && <time dateTime={time}>{time}</time>}
            <span>{title}</span>
          </button>
          {!time && <small>{dateLabel}</small>}
        </div>
      })}
    </div>
  </>
}
