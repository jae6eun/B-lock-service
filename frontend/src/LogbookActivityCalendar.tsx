import {useState} from 'react'
import {shiftDay,shiftMonth} from './logbookActivity'

function level(minutes:number|undefined){
  if(minutes===undefined)return 0
  if(minutes===0)return 1
  return minutes<60?2:minutes<180?3:4
}

export function LogbookActivityCalendar({days,anchor}:{days:Map<string,number>;anchor:string}){
  const [month,setMonth]=useState<string|null>(null)
  const [selected,setSelected]=useState('')
  const first=month??anchor.slice(0,7)+'-01'
  const after=shiftMonth(first,1)
  const dates:string[]=[]
  for(let day=first;day<after;day=shiftDay(day,1))dates.push(day)
  const offset=(new Date(first).getUTCDay()+6)%7
  function describe(day:string){return day+' · '+(days.has(day)?days.get(day)+'분':'기록 없음')}
  return <section className="logbook-chart" aria-label="활동 캘린더">
    <h4>활동 캘린더</h4>
    <div className="logbook-chart-nav"><button aria-label="이전 달" onClick={()=>setMonth(shiftMonth(first,-1))}>‹</button>
      <strong>{Number(first.slice(0,4))}년 {Number(first.slice(5,7))}월</strong>
      <button aria-label="다음 달" onClick={()=>setMonth(after)}>›</button></div>
    <div className="logbook-calendar-grid">
      {Array.from('월화수목금토일',d=><small key={d}>{d}</small>)}
      {dates.map((day,i)=><button key={day} style={i===0?{gridColumnStart:offset+1}:undefined}
        data-level={level(days.get(day))} aria-label={describe(day)} title={describe(day)}
        aria-pressed={selected===day} onClick={()=>setSelected(day)}>{Number(day.slice(-2))}</button>)}
    </div>
    <small>빈 칸은 미기록 · 색이 진할수록 누적 시간이 깁니다.</small>
    <p aria-live="polite">{selected>=first&&selected<after?describe(selected):'날짜를 선택하면 누적 시간을 확인할 수 있어요.'}</p>
  </section>
}
