import type { Block } from './block'

export type Period = 'day' | 'week' | 'month'
export type ActivityTotal = { name: string; minutes: number; estimated: number; ids: string[] }
type Interval = [number, number]

export function periodBounds(date: string, period: Period) {
  const start = new Date(date + 'T00:00:00Z')
  if (period === 'week') start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7)
  if (period === 'month') start.setUTCDate(1)
  const end = new Date(start)
  if (period === 'month') end.setUTCMonth(end.getUTCMonth() + 1)
  else end.setUTCDate(end.getUTCDate() + (period === 'week' ? 7 : 1))
  return [start.toISOString().slice(0, 10), end.toISOString().slice(0, 10)] as const
}

function coveredMinutes(intervals: Interval[]) {
  let total = 0
  let end = -Infinity
  for (const [start, stop] of intervals.sort((a, b) => a[0] - b[0])) {
    total += Math.max(0, stop - Math.max(start, end))
    end = Math.max(end, stop)
  }
  return total
}

const minute = (date: string, time = '00:00') => Date.parse(`${date}T${time}+09:00`) / 60000

export function summarizeTime(blocks: Block[], first: string, after: string) {
  const start = minute(first)
  const end = minute(after)
  const intervals: Interval[] = []
  const exact: Interval[] = []
  const groups = new Map<string, Map<string, ActivityTotal>>()
  let activityMinutes = 0
  let estimatedMinutes = 0
  for (const block of blocks) {
    const from = Math.max(start, minute(block.startDate, block.startTime))
    const to = Math.min(end, minute(block.endDate, block.endTime))
    if (to <= from) continue
    const duration = to - from
    const estimated = block.startAccuracy === 'estimated' || block.endAccuracy === 'estimated'
    intervals.push([from, to])
    if (estimated) estimatedMinutes += duration
    else exact.push([from, to])
    activityMinutes += duration
    const key = block.category ?? 'unclassified'
    const activities = groups.get(key) ?? new Map<string, ActivityTotal>()
    groups.set(key, activities)
    const activity = activities.get(block.activityName) ?? { name: block.activityName, minutes: 0, estimated: 0, ids: [] }
    activities.set(block.activityName, activity)
    activity.minutes += duration
    if (estimated) activity.estimated += duration
    activity.ids.push(block.id)
  }
  const elapsed = coveredMinutes(intervals)
  const exactElapsed = coveredMinutes(exact)
  return {
    elapsed, exactElapsed, activityMinutes, estimatedMinutes, unrecorded: end - start - elapsed,
    groups: [...groups].map(([id, activities]) => ({
      id, activities: [...activities.values()],
      minutes: [...activities.values()].reduce((sum, item) => sum + item.minutes, 0),
    })),
  }
}

export type TimeSummary = ReturnType<typeof summarizeTime>
