import type { TimelineSegment } from './block'
import { isTravelBlock } from './blockDetails'
import { categories, type Category } from './categories'

type Interval = [start: number, end: number]

function minute(time: string) {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

function coveredMinutes(intervals: Interval[]) {
  let total = 0
  let coveredUntil = 0
  for (const [start, end] of intervals.sort((a, b) => a[0] - b[0])) {
    total += Math.max(0, end - Math.max(start, coveredUntil))
    coveredUntil = Math.max(coveredUntil, end)
  }
  return total
}

function isSleep(block: TimelineSegment['block']) {
  const kind = block.details?.['수면·휴식 구분']
  if (kind === '휴식') return false
  if (kind === '야간 수면' || kind === '낮잠' || block.activityType === '수면') return true
  return block.category === 'sleep-rest' && /^(?:야간 수면|수면|낮잠)(?:$|\s|\()/u.test(block.activityName.trim())
}

export function lifeGardenPalette(segments: TimelineSegment[]): {
  primary?: Category
  secondary?: Category
  secondaryPetals?: 2 | 4
} {
  const records = segments.filter(({ block }) => !isTravelBlock(block)).map(segment => ({
    category: segment.block.category ?? 'other',
    sleep: isSleep(segment.block),
    interval: [minute(segment.start), minute(segment.end)] as Interval,
  }))
  const includeSleep = coveredMinutes(records.filter(record => record.sleep).map(record => record.interval)) >= 720
  const totals = categories.map(({ id }) => ({
    id,
    minutes: coveredMinutes(records.filter(record => record.category === id && (includeSleep || !record.sleep)).map(record => record.interval)),
  })).filter(total => total.minutes > 0).sort((a, b) => b.minutes - a.minutes)
  const [first, second] = totals
  if (!first) return {}
  if (!second) return { primary: first.id }

  // Use the closest of the existing 0/8, 2/8 and 4/8 secondary-petal patterns.
  const secondaryShare = second.minutes / (first.minutes + second.minutes)
  if (secondaryShare < 1 / 8) return { primary: first.id }
  return { primary: first.id, secondary: second.id, secondaryPetals: secondaryShare < 3 / 8 ? 2 : 4 }
}
