import type { Block } from './block'

export type TimelineDraft = { block: Block; planned: boolean; editing: boolean; schedule:boolean; allDay?:boolean; deadline?:{day:string;time:string|null} }

// 폼을 열 때마다 새로 만든다. 입력 중에는 Timeline만 갱신한다.
export function createTimelineDraft() {
  let current: TimelineDraft | null = null
  const listeners = new Set<() => void>()
  return {
    read: () => current,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    publish(draft: TimelineDraft) {
      current = draft
      for (const listener of listeners) listener()
    },
  }
}
