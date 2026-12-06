import { useMemo, useState } from 'react'
import type { Block } from './block'
import { categories, categoryColor } from './categories'
import { chartLayout } from './chartLayout'
import { periodBounds, summarizeTime } from './timeSummary'
import type { Period, TimeSummary } from './timeSummary'

const keys = [...categories.map(category => category.id), 'unclassified']
const color = (id: string) => categoryColor(id) ?? 'var(--theme-rule, #dce0e4)'
const label = (id: string) => categories.find(category => category.id === id)?.label ?? '미분류'
const periodNames = { day: '일', week: '주', month: '월' }
const format = (minutes: number) => `${Math.floor(minutes / 60)}시간 ${minutes % 60}분`

export function LifeFlower({ data, days = 1 }: { data: TimeSummary; days?: number }) {
  if (!data.activityMinutes) return null
  return <svg className="life-flower" viewBox="0 0 100 100" role="img" aria-label="카테고리별 하루 평균 활동 시간">
    <title>{data.groups.map(group => `${label(group.id)} ${group.minutes}분`).join(', ')}</title>
    <circle cx="50" cy="50" r="44" fill="none" stroke="#dce0e4" />
    {keys.map((key, index) => {
      const group = data.groups.find(item => item.id === key)
      if (!group) return null
      const length = 44 * Math.min(1, group.minutes / days / 1440)
      return <ellipse key={key} cx={50} cy={50 - length / 2} rx={Math.min(6, length / 2)} ry={length / 2}
        transform={`rotate(${index * 360 / keys.length} 50 50)`} fill={color(key)} stroke="#606970" strokeWidth=".35" />
    })}
  </svg>
}

export function LifeMap({ data, selection, onPick }: {
  data:TimeSummary; selection?:string; onPick:(key:string,ids:string[])=>void
}) {
  const map = useMemo(() => data.activityMinutes ? chartLayout(data.groups) : null, [data])
  return <section className="surface feature-status time-chart"><h2>Life Map</h2>
    {!map ? <p>시간이 있는 Block을 기록하면 활동 구성이 표시돼요.</p> : <>
      <svg viewBox="0 0 200 200" aria-label="활동 시간별 기록 선택">
        {map.cells.filter(cell => cell.depth === 2).map(cell => {
          const group = data.groups.find(g => g.id === cell.data.group)!
          const activity = group.activities.find(a => a.name === cell.data.name)!
          const name = activity.name || '활동명 미입력'
          const key = JSON.stringify([group.id,activity.name])
          const points = 'polygon' in cell ? cell.polygon : undefined
          const x = 'r' in cell ? cell.x : points!.reduce((sum,p)=>sum+p[0],0)/points!.length
          const y = 'r' in cell ? cell.y : points!.reduce((sum,p)=>sum+p[1],0)/points!.length
          const radius = 'r' in cell ? cell.r : Math.min(...points!.map(([a,b],i) => {
            const [c,d] = points![(i+1)%points!.length]
            return Math.abs((c-a)*(b-y)-(a-x)*(d-b))/(Math.hypot(c-a,d-b)||1)
          }))
          const size = Math.min(10,radius/2)
          const chars = Math.floor(radius*1.55/size)
          const pick = () => onPick(key,activity.ids)
          const groupPick = () => onPick(group.id,group.activities.flatMap(a=>a.ids))
          return <g key={key}>
            <g role="button" tabIndex={0} aria-label={name+' · '+format(activity.minutes)} aria-pressed={selection===key}
              onClick={pick} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();pick()}}}
              fill={color(group.id)} stroke={selection===key?'#262626':'#999'} strokeWidth={selection===key?1.6:.45}>
              <title>{label(group.id)} · {name} · {format(activity.minutes)}</title>
              {'r' in cell ? <circle cx={x} cy={y} r={cell.r}/> : <polygon points={points!.map(p=>p.join(',')).join(' ')}/>}
              {radius>13 && <text x={x} y={y+2} textAnchor="middle" fill="#242424" stroke="none" fontSize={size}>
                {name.length>chars ? name.slice(0,chars-1)+'…' : name}<tspan x={x} dy="1.2em">{activity.minutes}분</tspan>
              </text>}
            </g>
            {group.activities[0] === activity && radius>19 && <text role="button" tabIndex={0} aria-label={label(group.id)+' 전체'}
              x={x} y={y-size} textAnchor="middle" fontSize={size*.8} onClick={groupPick}
              onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();groupPick()}}}>{label(group.id)}</text>}
          </g>
        })}
        {map.cells.filter(cell=>cell.depth===1).map(cell=>'r' in cell ?
          <circle key={cell.data.group} cx={cell.x} cy={cell.y} r={cell.r} className="map-boundary"/> :
          <polygon key={cell.data.group} points={cell.polygon?.map(p=>p.join(',')).join(' ')} className="map-boundary"/>)}
      </svg>
      {selection && <div className="map-actions">{data.groups.filter(group=>group.activities.some(a=>JSON.stringify([group.id,a.name])===selection)).map(group =>
        <button key={group.id} onClick={()=>onPick(group.id,group.activities.flatMap(a=>a.ids))}>{label(group.id)} 전체 보기</button>)}
        <button onClick={()=>onPick('',[])}>선택 해제</button></div>}
    </>}
  </section>
}

export function Insight({ blocks, date, onDate }: { blocks: Block[]; date: string; onDate: (date: string) => void }) {
  const [period, setPeriod] = useState<Period>('day')
  const [first, after] = periodBounds(date, period)
  const data = useMemo(() => summarizeTime(blocks, first, after), [blocks, first, after])
  const previousDay = new Date(first + 'T00:00:00Z')
  previousDay.setUTCDate(previousDay.getUTCDate() - 1)
  const previous = summarizeTime(blocks, ...periodBounds(previousDay.toISOString().slice(0, 10), period))
  return <section className="surface feature-status time-chart">
    <h2>Insight</h2>
    <div className="record-filters">
      <label>기준 날짜 <input type="date" value={date} onChange={event => {
        if (/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(event.target.value)) onDate(event.target.value)
      }} /></label>
      <label>기간 <select value={period} onChange={event => setPeriod(event.target.value as Period)}>
        {Object.entries(periodNames).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select></label>
    </div>
    <dl className="time-metrics">
      <div><dt>기록 시간 · 겹침 제거</dt><dd>{format(data.elapsed)}</dd></div>
      <div><dt>정확 시각만 · 겹침 제거</dt><dd>{format(data.exactElapsed)}</dd></div>
      <div><dt>활동별 누적 · 각 Block 합산</dt><dd>{format(data.activityMinutes)}</dd></div>
      <div><dt>그중 추정 누적</dt><dd>{format(data.estimatedMinutes)}</dd></div>
      <div><dt>미기록 · 전체 선택 기간 기준</dt><dd>{format(data.unrecorded)}</dd></div>
    </dl>
    <p>이전 {periodNames[period]}의 기록 시간 {format(previous.elapsed)} · 활동별 누적 {format(previous.activityMinutes)}</p>
    <LifeFlower data={data} days={(Date.parse(after) - Date.parse(first)) / 86400000} />
    {data.groups.length === 0 && <p>선택한 기간에 시간이 기록된 활동이 없어요.</p>}
    <ul className="chart-legend">{data.groups.map(group => <li key={group.id}>
      <i style={{ background: color(group.id) }} />{label(group.id)} · {format(group.minutes)}
      {' · 추정 '}{format(group.activities.reduce((sum, item) => sum + item.estimated, 0))}
    </li>)}</ul>
  </section>
}
