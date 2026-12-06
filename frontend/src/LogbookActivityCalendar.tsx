import {useState} from 'react'
import {PixelButton} from './PixelControls'
import {shiftDay,shiftMonth} from './logbookActivity'

function level(minutes:number|undefined){
  if(minutes===undefined)return 0
  if(minutes===0)return 1
  return minutes<60?2:minutes<180?3:4
}

const legend=['기록 없음','0분','1–59분','1–3시간 미만','3시간 이상']

export function LogbookActivityCalendar({days,anchor}:{days:Map<string,number>;anchor:string}){
  const [month,setMonth]=useState<string|null>(null)
  const [selected,setSelected]=useState('')
  const last=month??anchor.slice(0,7)+'-01'
  const first=shiftMonth(last,-5)
  const after=shiftMonth(last,1)
  const offset=(new Date(first).getUTCDay()+6)%7
  const dates:string[]=[]
  for(let day=first;day<after;day=shiftDay(day,1))dates.push(day)
  const columns=Math.ceil((dates.length+offset)/7)
  const active=selected>=first && selected<after?selected:month?shiftDay(after,-1):anchor
  function describe(day:string){return day+' · '+(days.has(day)?days.get(day)+'분':'기록 없음')}
  return <section className="logbook-chart logbook-heatmap" aria-label="활동 캘린더">
    <header className="logbook-chart-header">
      <h4>활동 캘린더</h4>
      <div className="logbook-chart-nav">
        <PixelButton variant="icon" aria-label="이전 달" onClick={()=>{setMonth(shiftMonth(last,-1));setSelected('')}}>‹</PixelButton>
        <PixelButton variant="icon" aria-label="다음 달" onClick={()=>{setMonth(after);setSelected('')}}>›</PixelButton>
      </div>
    </header>
    <div className="logbook-heatmap-scroll">
      <div className="logbook-calendar-grid" style={{gridTemplateColumns:'12px repeat('+columns+',var(--heat-cell))'}}>
        {Array.from({length:6},(_,i)=>{
          const start=shiftMonth(first,i)
          const index=Math.round((Date.parse(start)-Date.parse(first))/86400000)
          return <span className="heat-month" key={start} title={start.slice(0,7)}
            style={{gridColumn:2+Math.floor((index+offset)/7),gridRow:1}}>{Number(start.slice(5,7))}월</span>
        })}
        {Array.from('월화수목금토일',(day,i)=><span key={day} className="heat-weekday" style={{gridRow:i+2}}>{day}</span>)}
        {dates.map((day,i)=><button type="button" key={day}
          style={{gridColumn:2+Math.floor((i+offset)/7),gridRow:2+(i+offset)%7}}
          data-date={day} data-level={level(days.get(day))} aria-label={describe(day)} title={describe(day)}
          tabIndex={active===day?0:-1} aria-pressed={selected===day} onFocus={()=>setSelected(day)} onClick={()=>setSelected(day)}
          onKeyDown={event=>{
            const delta={ArrowUp:-1,ArrowDown:1,ArrowLeft:-7,ArrowRight:7}[event.key]
            if(!delta)return
            event.preventDefault()
            const next=dates[i+delta]
            if(next)event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-date="${next}"]`)?.focus()
          }}/>)}
      </div>
    </div>
    <div className="heat-legend">
      <span>{selected && describe(selected)}</span>
      <div aria-label="활동 시간 색상 범례">
        {legend.map((label,i)=><i key={label} data-level={i} title={label} role="img" aria-label={label}/>)}
      </div>
    </div>
  </section>
}
