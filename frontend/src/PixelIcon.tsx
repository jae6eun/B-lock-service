const paths: Record<string, string> = {
  relationships: 'M4 2h4v4H4zM2 14v-3h1V9h6v2h1v3M10 3h3v4h-3M11 9h2v2h2v3',
  daily: 'M2 7h2V5h2V3h4v2h2v2h2v7H2zM6 14V9h4v5',
  learning: 'M2 3h5v1h2V3h5v9H9v1H7v-1H2zM8 4v8',
  work: 'M3 3h10v8H3zM1 13h14',
  'self-care': 'M6 2h4v5H6zM3 14v-4h2V9h6v1h2v4',
  'sleep-rest': 'M2 5v9M2 10h12v4M4 7h3v3M7 8h5v2',
  gap: 'M4 2h8M4 14h8M5 2v3l3 3-3 3v3M11 2v3L8 8l3 3v3',
  other: 'M3 3h3v3H3zM10 3h3v3h-3zM3 10h3v3H3zM10 10h3v3h-3z',
  place: 'M5 2h6v2h2v5h-2v2H9v3H7v-3H5V9H3V4h2zM7 5h2v2H7z',
  phone: 'M3 2h4v4H5v2h2v2h2v2h2v-2h3v4h-4v-1H7v-2H5V9H3V6H2V3h1z',
  meal: 'M2 2v5h4V2M4 2v12M10 2h3v8h-3zM12 10v4',
  bus: 'M3 2h10v10H3zM4 5h8v4H4zM4 12v2h2v-2M10 12v2h2v-2',
  train: 'M4 2h8v10H4zM5 4h6v4H5zM5 12l-2 3M11 12l2 3M6 10h1M9 10h1',
  car: 'M2 8h1l2-4h6l2 4h1v4H2zM3 8h10M3 12v2M13 12v2',
  walk: 'M7 1h3v3H7zM8 5v4l-3 5M8 9l3 5M5 9l3-4 4 3',
  bike: 'M1 9h5v5H1zM10 9h5v5h-5zM4 11l4-6 4 6M7 4h3',
  move: 'M2 8h11M10 5h1v1h1v1h1v1h1v1h-1v1h-1v1h-1',
  exercise: 'M1 6h2v4H1zM3 4h2v8H3zM5 8h6M11 4h2v8h-2zM13 6h2v4h-2z',
  library: 'M1 5h14L8 1zM2 14h12M4 6v7M8 6v7M12 6v7',
  calendar: 'M2 4h12v10H2zM2 7h12M5 2v4M11 2v4',
  add: 'M8 2v12M2 8h12',
  close: 'M4 4h1v1h1v1h1v1h2v-1h1V5h1V4h1M4 12h1v-1h1v-1h1V9h2v1h1v1h1v1h1',
  search: 'M2 2h8v8H2zM10 10h2v2h2v2',
  save: 'M2 2h9v2h3v10H2zM5 2v4h6V4M5 14V9h6v5',
  clock: 'M5 2h6v2h2v2h1v4h-1v2h-2v2H5v-2H3v-2H2V6h1V4h2zM8 4v4h3',
  check: 'M2 8h2v2h2v2h2v-2h2V8h2V6h2V4',
  warning: 'M7 2h2v2h1v2h1v2h1v2h1v2h1v2H2v-2h1v-2h1V8h1V6h1V4h1zM8 6v4M8 11v1',
  insight: 'M2 14h12M3 12V8h2v4M7 12V3h2v9M11 12V6h2v6',
  edit: 'M2 10 10 2h2l2 2v2L6 14H2zM9 3l4 4M2 10l4 4',
  delete: 'M2 4h12M6 4V2h4v2M4 4l1 10h6l1-10M7 6v6M9 6v6',
  photo: 'M2 3h12v10H2zM3 11l4-4 3 3 2-2 2 2M10 5h2v2h-2z',
  journal: 'M3 2h8v2h2v10H3zM5 6h6M5 9h6M5 11h4',
}

export function PixelIcon({ name, activity = false }: { name?: string | null; activity?: boolean }) {
  return <svg className="pixel-icon" width="16" height="16" viewBox={activity && name === 'learning' ? '1 2 14 12' : '0 0 16 16'} fill="none"
    stroke="currentColor" strokeWidth="1.25" strokeLinejoin="miter" aria-hidden="true">
    <path d={paths[name ?? 'other'] ?? paths.other} />
  </svg>
}
