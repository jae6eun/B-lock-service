import {DuringRoute} from './TravelRoute'
import {isExercise} from './blockDetails'
import {PlaceLabel} from './PlaceLabel'
import type { Archive } from './workspaceApi'
import { periodBounds, summarizeTime } from './timeSummary'
import { useState } from 'react'
import { getTimelineSegments } from './block'
import type { Block } from './block'
import { categories } from './categories'

function recordName(block: Block) {
  return <><PlaceLabel id={block.placeId} alias={block.place}/>{(block.place || block.placeId) && block.activityName && ' · '}{block.activityName} <DuringRoute block={block}/></>
}

function money(blocks: Block[]) {
  return blocks.reduce((sum, block) => sum + BigInt(block.amountKrw ?? 0), 0n).toLocaleString('ko-KR')
}

function RecordList({ blocks, onOpen }: { blocks: Block[]; onOpen?: (block: Block, element: HTMLElement) => void }) {
  if (!blocks.length) return <p>해당하는 기록이 없어요.</p>
  return (
    <ul className="record-list">
      {blocks.map(block => (
        <li key={block.id}>
          {onOpen ? <button onClick={event => onOpen(block, event.currentTarget)}>{recordName(block)}</button> : <strong>{recordName(block)}</strong>}
          <div>{block.startDate} {block.startAccuracy === 'estimated' && '약 '}{block.startTime}
            {' – '}{block.endDate} {block.endAccuracy === 'estimated' && '약 '}{block.endTime}</div>
          <div>{categories.find(item => item.id === block.category)?.label ?? '미분류'}</div>
          {!!block.people?.length && <div>{block.people.join(', ')}</div>}
          {!!block.menus?.length && <div>{block.menus.join(', ')}</div>}
          {block.amountKrw !== null && <div>{money([block])}원</div>}
          {block.memo && <p className="record-memo">{block.memo}</p>}
        </li>
      ))}
    </ul>
  )
}

type Filter = 'keyword' | 'activity' | 'place' | 'people' | 'menus' | 'memo' | 'amount' | 'category' | 'date'

const filters: { key: Filter; label: string }[] = [
  { key: 'keyword', label: '키워드' }, { key: 'activity', label: '활동' },
  { key: 'place', label: '장소' }, { key: 'people', label: '사람' }, { key: 'menus', label: '메뉴' },
  { key: 'memo', label: '메모' }, { key: 'amount', label: '지출 (원)' },
  { key: 'category', label: '카테고리' }, { key: 'date', label: '날짜·기간' },
]

export function SearchRecords({ blocks, query, onOpen }: { blocks: Block[]; query: string; onOpen: (block: Block, element: HTMLElement) => void }) {
  const [filter, setFilter] = useState<Filter>('keyword')
  const [value, setValue] = useState(query)
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const needle = value.trim().toLocaleLowerCase()
  const invalidDates = !!start && !!end && end < start
  const matches = blocks.filter(block => {
    const fields = {
      activity: [block.activityName], place: [block.place], people: block.people ?? [],
      menus: block.menus ?? [], memo: [block.memo ?? ''],
    }
    if (filter === 'date') return !invalidDates && inPeriod(block, start, end)
    if (filter === 'category') return !value || (block.category ?? 'unclassified') === value
    if (filter === 'amount') return !needle || (block.amountKrw !== null && String(block.amountKrw) === needle)
    const texts = filter === 'keyword' ? Object.values(fields).flat() : fields[filter]
    return texts.some(item => item.toLocaleLowerCase().includes(needle)) || !needle
  })
  return (
    <section className="surface feature-status">
      <h2>Search</h2>
      <div className="record-filters">
        <label>검색 조건 <select value={filter} onChange={event => {
          setFilter(event.target.value as Filter)
          setValue('')
        }}>{filters.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label>
        {filter === 'date' ? <>
          <label>시작일 <input type="date" value={start} onChange={event => setStart(event.target.value)} /></label>
          <label>종료일 <input type="date" value={end} onChange={event => setEnd(event.target.value)} /></label>
        </> : filter === 'category' ? (
          <label>카테고리 <select value={value} onChange={event => setValue(event.target.value)}>
            <option value="">전체</option><option value="unclassified">미분류</option>
            {categories.map(category => <option key={category.id} value={category.id}>{category.label}</option>)}
          </select></label>
        ) : <label>검색어 <input type="search" value={value} onChange={event => setValue(event.target.value)} /></label>}
      </div>
      {filter === 'date' && invalidDates ? <p role="alert">종료일을 시작일 이후로 선택하세요.</p> : <RecordList blocks={matches} onOpen={onOpen} />}
    </section>
  )
}

function inPeriod(block: Block, start: string, end: string) {
  return (!start || block.endDate > start || (block.endDate === start && getTimelineSegments([block], start).length > 0))
    && (!end || block.startDate <= end)
}

export function RecordArea({ page, blocks }: { page: string; blocks: Block[] }) {
  const [name, setName] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [category, setCategory] = useState('')
  const finance = page === 'Finance'
  const health = page === 'Health'
  const invalidDates = !!start && !!end && end < start
  const namesFor = (block: Block) => page === 'People' ? block.people ?? [] : block.duringRoute ? [] : block.placeId ? ['id:'+block.placeId] : block.place ? ['text:'+block.place] : []
  const eligible = blocks.filter(block => finance ? block.amountKrw !== null
    : health ? block.category === 'sleep-rest' || (isExercise(block) || block.activityType === '수면' || !!block.details?.['수면 및 휴식']) : namesFor(block).length > 0)
  const names = [...new Set(eligible.flatMap(namesFor))].sort((a, b) => a.localeCompare(b, 'ko'))
  const list = eligible.filter(block => (!name || namesFor(block).includes(name)) && (!category || (block.category ?? 'unclassified') === category) && inPeriod(block, start, end))
  const exact = list.filter(block => block.startAccuracy === 'exact' && block.endAccuracy === 'exact')
  const startOfRecords = list.reduce((date, block) => date < block.startDate ? date : block.startDate, '9999-12-31')
  const lastDay = list.reduce((date, block) => date > block.endDate ? date : block.endDate, '0001-01-01')
  const minutes = health && list.length ? summarizeTime(list, startOfRecords, periodBounds(lastDay, 'day')[1]).exactElapsed : 0
  return (
    <section className="surface feature-status">
      <h2>{page}</h2>
      <div className="record-filters">
        {!health && <label>{page === 'People' ? '사람' : '장소'} <select value={name} onChange={event => setName(event.target.value)}>
          <option value="">전체</option>{names.map(item => <option key={item} value={item}>{page==='People'?item:item.startsWith('id:')?
            <PlaceLabel id={item.slice(3)} alias={eligible.find(b=>b.placeId===item.slice(3))?.place} textOnly/>:item.slice(5)}</option>)}
        </select></label>}
        {finance && <label>카테고리 <select value={category} onChange={event => setCategory(event.target.value)}>
          <option value="">전체</option><option value="unclassified">미분류</option>
          {categories.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
        </select></label>}
        {<>
          <label>시작일 <input type="date" value={start} onChange={event => setStart(event.target.value)} /></label>
          <label>종료일 <input type="date" value={end} onChange={event => setEnd(event.target.value)} /></label>
        </>}
      </div>
      {invalidDates ? <p role="alert">종료일을 시작일 이후로 선택하세요.</p> : <>
        {page === 'People' && name && list.length > 0 && <p>최근 함께한 기록 {list.map(block => block.startDate).sort().at(-1)} · {[...new Set(list.map(block => block.place).filter(Boolean))].join(' · ')}</p>}
        {page === 'Places' && name && <p>관련 Block {list.length}건 · 기록된 지출 {money(list)}원</p>}
        {finance && <p>기록된 지출 합계 {money(list)}원 · {list.length}건</p>}
        {health && <p>수면·휴식·운동 · 정확한 시각 · 겹침 제거 {minutes.toLocaleString('ko-KR')}분 · 추정 기록 {list.length - exact.length}건</p>}
        <RecordList blocks={list} />
      </>}
    </section>
  )
}

export function LifeOverview({blocks, archives, groups, status, onOpen}: {
  blocks:Block[]; archives:Archive[]; groups:{id:string;title:string}[]; status:string; onOpen:(page:string,id:string)=>void
}) {
  const recent = [...blocks].sort((a,b) => (b.startDate+b.startTime).localeCompare(a.startDate+a.startTime))
  return <section className="life-overview"><h2>Life Overview</h2>{status ? <p>{status}</p> :
    (['reading','collection'] as const).map(kind => {
      const items = archives.filter(a => a.kind === kind)
      const block = recent.find(b => items.some(a => b.archiveIds?.includes(a.id)))
      const item = items.find(a => block?.archiveIds?.includes(a.id)) ?? items[0]
      const page = kind === 'reading' ? 'Reading' : 'Logbooks'
      const minutes = block && (Date.parse(block.endDate+'T'+block.endTime+'+09:00') - Date.parse(block.startDate+'T'+block.startTime+'+09:00')) / 60000
      return <article key={kind}><h3>{page}</h3>{item ? <>
        <button onClick={() => onOpen(page,item.id)}>{item.title} ›</button>
        <small>{groups.find(g => g.id === item.group_id)?.title}</small>
        {block && <><p>{block.startDate} · {block.activityName || block.place}</p>
          {kind === 'reading' ? <p>{[block.details?.['읽은 범위'],block.memo].filter(Boolean).join(' · ')}</p> :
          <p>{block.startAccuracy === 'estimated' || block.endAccuracy === 'estimated' ? '약 ' : ''}{minutes}분 {block.memo}</p>}</>}
      </> : <p>{kind === 'reading' ? '아직 등록한 책이 없어요.' : '아직 등록한 Logbook이 없어요.'}</p>}</article>
    })}</section>
}
