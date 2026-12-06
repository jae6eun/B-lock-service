import type { ReactNode } from 'react'
import { PixelNavItem } from './PixelControls'

const groups = [
  { title: 'Overview', pages: ['Home'] },
  { title: 'Time', pages: ['Timeline & Blog', 'Planner', 'Insight'] },
  { title: 'My Life', pages: ['Logbooks', 'People', 'Places', 'Reading', 'Travel', 'Finance', 'Health'] },
]

const pixelNavigation: Record<string, string> = {
  Home:'daily', 'Timeline & Blog':'calendar', Planner:'calendar', Focus:'clock',
  Insight:'insight', Logbooks:'journal', People:'relationships', Places:'place',
  Reading:'learning', Travel:'move', Finance:'save', Health:'exercise',
}

const paths: Record<string, string> = {
  Home: 'M2 8 8 3l6 5v6H3V8',
  'Timeline & Blog': 'M4 2v12M7 4h6M7 8h4M7 12h6',
  Planner: 'M2 4h12v10H2zM2 7h12M5 2v4M11 2v4',
  Focus: 'M6 2h4M8 5a4.5 4.5 0 1 0 .1 0M8 7v3',
  Insight: 'M2 14h12M4 12V8M8 12V4M12 12V6',
  Logbooks: 'M2 4h5l2 2h5v7H2z',
  People: 'M8 2a3 3 0 1 0 .1 0M2 14c0-6 12-6 12 0',
  Places: 'M8 14S3 9 3 6a5 5 0 0 1 10 0c0 3-5 8-5 8z',
  Reading: 'M8 4Q5 2 2 3v10q3-1 6 1 3-2 6-1V3q-3-1-6 1v10',
  Travel: 'M2 5h12v9H2zM6 5V3h4v2',
  Finance: 'M2 4h11v9H2zM9 7h5v3H9z',
  Health: 'M1 8h4l2-5 2 10 2-5h4',
}

export function AppLayout({ pixelDay, page, onNavigate, children }: {
  pixelDay?: boolean
  page: string
  onNavigate: (page: string) => void
  children: ReactNode
}) {
  return (
    <div className="app-layout">
      <nav className="sidebar" data-pixel-controls={pixelDay || undefined} aria-label="주 메뉴">
        {groups.map(group => (
          <section key={group.title}>
            <h2>{group.title}</h2>
            {group.pages.map(name => pixelDay ?
              <PixelNavItem key={name} current={page===name} icon={pixelNavigation[name]} onClick={() => onNavigate(name)}>{name==='Planner'?'Planner & Focus':name}</PixelNavItem> : (
              <button type="button" key={name} aria-current={page === name ? 'page' : undefined}
                onClick={() => onNavigate(name)}><svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none"
                  stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round"><path d={paths[name]} /></svg>{name==='Planner'?'Planner & Focus':name}</button>
            ))}
          </section>
        ))}
      </nav>
      <div className="app-layout__content">{children}</div>
    </div>
  )
}

export function FeatureStatus({ title }: { title: string }) {
  return <section className="surface feature-status"><h2>{title}</h2><p>아직 연결되지 않았어요.</p></section>
}
