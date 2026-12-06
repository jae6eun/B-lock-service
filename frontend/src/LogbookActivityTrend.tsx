import {useState} from 'react'
import {PixelButton} from './PixelControls'
import {activityPeriods,shiftDay} from './logbookActivity'

export function LogbookActivityTrend({days,anchor}:{days:Map<string,number>;anchor:string}){
  const [mode,setMode]=useState<'week'|'month'>('week')
  const periods=activityPeriods(days,anchor,mode)
  const maxHours=Math.max(1,Math.ceil(Math.max(...periods.map(p=>p.minutes))/60))
  return <section className="logbook-chart" aria-label="활동 시간 추이">
    <header className="logbook-chart-header">
      <h4>활동 시간 추이</h4>
      <div className="logbook-chart-nav">{(['week','month'] as const).map(p=><PixelButton key={p} variant={p===mode?'primary':'secondary'}
        aria-pressed={p===mode} onClick={()=>setMode(p)}>{p==='week'?'주간':'월간'}</PixelButton>)}</div>
    </header>
    <div className="logbook-trend-chart">
      <div className="logbook-trend-scale" aria-hidden="true"><span>{maxHours}h</span><span>0h</span></div>
      <ul className="logbook-trend" style={{gridTemplateColumns:'repeat('+periods.length+', minmax(0,1fr))'}}>
        {periods.map(p=>{
          const end=shiftDay(p.end,-1)
          const hours=Math.floor(p.minutes/60)
          const minutes=p.minutes%60
          const description=p.start+' ~ '+end+' · '+(p.recorded?(hours?hours+'시간 ':'')+minutes+'분':'기록 없음')
          return <li key={p.start} tabIndex={0} aria-label={description} title={description}>
            <span className="logbook-track" aria-hidden="true" data-recorded={p.recorded}>
              <i style={{height:p.recorded?Math.max(2,100*p.minutes/(60*maxHours))+'%':0}}/>
            </span>
            <span>{mode==='week'?p.start.slice(5):Number(p.start.slice(5,7))+'월'}</span>
            <span className="logbook-trend-tip" aria-hidden="true">{description}</span>
          </li>
        })}
      </ul>
    </div>
  </section>
}
