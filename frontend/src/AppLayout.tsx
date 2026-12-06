import type { ReactNode, Ref } from 'react'
import { PixelNavItem } from './PixelControls'

import { submissionGroups } from './submissionNavigation'

const pixelNavigation: Record<string, string> = {
  'Timeline & Blog':'calendar', 'Planner & Focus':'calendar',
  Insight:'insight', Logbooks:'journal', People:'relationships', Places:'place',
  Reading:'learning', Travel:'move', Finance:'save', Health:'exercise',
}

export function AppLayout({ page, onNavigate, children, focusMini, sidebarRef, contentRef }: {
  page: string
  onNavigate: (page: string) => void
  children: ReactNode
  focusMini?: ReactNode
  sidebarRef?: Ref<HTMLDivElement>
  contentRef?: Ref<HTMLDivElement>
}) {
  return (
    <div className="app-layout">
      <div className="sidebar-shell" ref={sidebarRef}>
      <nav className="sidebar" data-pixel-controls aria-label="주 메뉴">
        {submissionGroups.map(group => (
          <section key={group.title}>
            <h2>{group.title}</h2>
            {group.pages.map(name => (
              <PixelNavItem key={name} current={page===name} icon={pixelNavigation[name]} onClick={() => onNavigate(name)}>{name}</PixelNavItem>
            ))}
          </section>
        ))}
      </nav>
      {focusMini}
      </div>
      <div className="app-layout__content" ref={contentRef}>{children}</div>
    </div>
  )
}

export function FeatureStatus({ title }: { title: string }) {
  return <section className="surface feature-status"><h2>{title}</h2><p>아직 연결되지 않았어요.</p></section>
}
