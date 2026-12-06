import { hierarchy, pack } from 'd3-hierarchy'
import type { HierarchyNode } from 'd3-hierarchy'
import { voronoiTreemap } from 'd3-voronoi-treemap'
import type { TimeSummary } from './timeSummary'

type Point = [number, number]
type Item = { name: string; group: string; minutes: number; children?: Item[] }
type Cell = HierarchyNode<Item> & { polygon?: Point[] }

function area(points: Point[]) {
  return Math.abs(points.reduce((sum, [x, y], index) => {
    const [nextX, nextY] = points[(index + 1) % points.length]
    return sum + x * nextY - y * nextX
  }, 0)) / 2
}

export function chartLayout(groups: TimeSummary['groups']) {
  const root: Item = {
    name: '', group: '', minutes: 0,
    children: groups.map(group => ({
      name: group.id, group: group.id, minutes: 0,
      children: group.activities.map(activity => ({
        name: activity.name, group: group.id, minutes: activity.minutes,
      })),
    })),
  }
  const tree = hierarchy(root).sum(item => item.minutes)
  const clip: Point[] = Array.from({ length: 96 }, (_, index) => {
    const angle = index / 96 * Math.PI * 2
    return [100 + 98 * Math.cos(angle), 100 + 98 * Math.sin(angle)]
  })
  // 데이터가 많은 경우 브라우저에서 반복 계산하는 양을 제한한다.
  if (tree.leaves().length <= 36) {
    try {
      let seed = 17
      voronoiTreemap().clip(clip).prng(() => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        return seed / 4294967296
      }).maxIterationCount(60)(tree)
      const error = (tree.descendants() as Cell[]).slice(1).map(node => {
        const parent = node.parent as Cell
        if (!node.polygon || !parent.polygon || !parent.value) return Infinity
        const desired = (node.value ?? 0) / parent.value
        return Math.abs(area(node.polygon) / area(parent.polygon) - desired) / desired
      })
      if (error.every(value => value <= 0.10)) {
        return { mode: 'voronoi' as const, cells: (tree.descendants() as Cell[]).slice(1) }
      }
    } catch {
      // 일부 편차가 큰 입력에서 다각형 생성이 실패할 수 있다.
    }
  }
  return { mode: 'pack' as const, cells: pack<Item>().size([200, 200])(tree).descendants().slice(1) }
}
