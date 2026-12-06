import type { Plan } from './workspaceApi'
import { PixelButton } from './PixelControls'
import { useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import type { Block } from './block'

export type BlockAnchor = { element: HTMLElement; entry?:'activity'|'travel'|'deadline'; selection?:{start:number;end:number}; seed?:Partial<Block>; focusSeed?:Partial<Block>; editPlan?:Plan; plan?:Plan; time?: string; block?: Block; date?: string; title?: string; source?: {plan:string} | {session:string;focusedMs:number} }

export function BlockPopover({ pixelDay, anchor, onClose, children }: {
  pixelDay?: boolean
  anchor: BlockAnchor
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const popover = ref.current
    if (!popover) return
    popover.style.removeProperty('--block-popover-height')
    popover.style.removeProperty('--block-popover-room')
    popover.showPopover()
    // 체류 구간이 병합되어 클릭한 장소 버튼이 사라져도 폼의 기준 위치를 유지한다.
    const column = anchor.element.closest('.home-story,.home-timeline')
    let lastRect = anchor.element.getBoundingClientRect()
    const edge = 8
    let openingPosition: { left: number; top: number; height: number } | undefined
    function position() {
      if (!popover) return
      if (anchor.element.isConnected) lastRect = anchor.element.getBoundingClientRect()
      const rect = lastRect
      const { offsetWidth: width, offsetHeight: height } = popover
      const timeline = column?.getBoundingClientRect()
      const left = timeline ? (timeline.right +width+2*edge<=window.innerWidth ? timeline.right +edge : timeline.left-width-edge) : rect.left
      const below = window.innerHeight - rect.bottom
      const top = below >= height + edge || below >= rect.top
        ? rect.bottom + edge
        : rect.top - height - edge
      const fitLeft = (x: number) => Math.max(edge, Math.min(x, window.innerWidth - width - edge))
      const initialTop = Math.max(edge, Math.min(timeline ? rect.top : top, window.innerHeight - height - edge))
      if (pixelDay) {
        // Reserve room for conditional fields so the footer stays in place.
        openingPosition ??= { left: fitLeft(left), top: initialTop, height: height + 128 }
        popover.style.setProperty('--block-popover-height', `${openingPosition.height}px`)
        const pinnedTop = Math.max(edge, Math.min(openingPosition.top, window.innerHeight - 240 - edge))
        popover.style.left = `${fitLeft(openingPosition.left)}px`
        popover.style.top = `${pinnedTop}px`
        popover.style.setProperty('--block-popover-room', `${window.innerHeight - pinnedTop - edge}px`)
        return
      }
      popover.style.left = `${fitLeft(left)}px`
      popover.style.top = `${initialTop}px`
    }
    const observer = new ResizeObserver(position)
    if (!pixelDay) observer.observe(popover)
    position()
    const firstField = popover.querySelector<HTMLInputElement>('.entry-row input')
    ;(firstField ?? popover).focus({ preventScroll: true })
    window.addEventListener('resize', position)
    if (!pixelDay) window.addEventListener('scroll', position, true)
    return () => {
      popover.hidePopover()
      observer.disconnect()
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
      anchor.element.focus({ preventScroll: true })
    }
  }, [anchor, pixelDay])

  return (
    <div ref={ref} popover="manual" role="dialog" aria-label="Block 입력" tabIndex={-1} className="block-popover" data-pixel-popover={pixelDay || undefined} data-pixel-controls={pixelDay || undefined}
      onKeyDown={event => { if (event.key === 'Escape') onClose() }}>
      {pixelDay ? <PixelButton variant="icon" icon="close" className="block-popover__close"
        aria-label="입력 취소" title="입력 취소" onClick={onClose} /> :
        <button type="button" className="block-popover__close" onClick={onClose}>입력 취소</button>}
      {children}
    </div>
  )
}
