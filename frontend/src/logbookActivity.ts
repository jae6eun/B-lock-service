import type {Block} from './block'
import {periodBounds} from './timeSummary'

const dayMs = 86400000

export function shiftDay(day:string, offset:number) {
  return new Date(Date.parse(day)+offset*dayMs).toISOString().slice(0,10)
}

export function shiftMonth(day:string, offset:number) {
  const date=new Date(day.slice(0,7)+'-01T00:00:00Z')
  date.setUTCMonth(date.getUTCMonth()+offset)
  return date.toISOString().slice(0,10)
}

// Block dates and clocks already represent Seoul local time. Split using civil midnights.
export function dailyActivity(blocks:Block[]) {
  const days=new Map<string,number>()
  for(const block of blocks){
    const start=Date.parse(block.startDate+'T'+block.startTime+'Z')
    const end=Date.parse(block.endDate+'T'+block.endTime+'Z')
    if(start===end && !days.has(block.startDate))days.set(block.startDate,0)
    for(let midnight=Date.parse(block.startDate);midnight<end;midnight+=dayMs){
      const date=new Date(midnight).toISOString().slice(0,10)
      const minutes=(Math.min(end,midnight+dayMs)-Math.max(start,midnight))/60000
      days.set(date,(days.get(date)??0)+minutes)
    }
  }
  return days
}

export function activityPeriods(days:Map<string,number>,anchor:string,mode:'week'|'month'){
  const [last]=periodBounds(anchor,mode)
  const count=mode==='week'?8:6
  return Array.from({length:count},(_,i)=>{
    const offset=i-count+1
    const start=mode==='week'?shiftDay(last,7*offset):shiftMonth(last,offset)
    const end=mode==='week'?shiftDay(start,7):shiftMonth(start,1)
    let minutes=0, recorded=false
    for(let day=start;day<end;day=shiftDay(day,1)){
      if(days.has(day))recorded=true
      minutes+=days.get(day)??0
    }
    return {start,end,minutes,recorded}
  })
}
