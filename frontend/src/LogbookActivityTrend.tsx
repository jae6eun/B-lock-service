import {useState} from 'react'
import {activityPeriods,shiftDay} from './logbookActivity'

export function LogbookActivityTrend({days,anchor}:{days:Map<string,number>;anchor:string}){
  const [mode,setMode]=useState<'week'|'month'>('week')
  const periods=activityPeriods(days,anchor,mode)
  const max=Math.max(1,...periods.map(p=>p.minutes))
  return <section className="logbook-chart" aria-label="활동 시간 추이"><h4>활동 시간 추이</h4>
    <div className="logbook-chart-nav">{(['week','month'] as const).map(p=><button key={p} aria-pressed={p===mode}
      onClick={()=>setMode(p)}>{p==='week'?'주간':'월간'}</button>)}</div>
    <small>{anchor} 기준 · {mode==='week'?'8주 (월요일 시작)':'6개월'} · 누적 활동 시간</small>
    {days.size===0?<p>연결한 활동 기록이 없어요.</p>:<ul className="logbook-trend">
      {periods.map(p=><li key={p.start} title={p.start+' ~ '+shiftDay(p.end,-1)}>
        <span>{mode==='week'?p.start.slice(5):p.start.slice(0,7)}</span>
        <span className="logbook-track" aria-hidden="true"><i style={{width:(100*p.minutes/max)+'%'}}/></span>
        <span>{p.recorded?p.minutes.toLocaleString()+'분':'미기록'}</span>
      </li>)}
    </ul>}
  </section>
}
