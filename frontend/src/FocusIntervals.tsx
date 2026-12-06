import {seoulDateTime} from './blockApi'

import {duration,focusedTime} from './focusTime'
function stamp(ms:number) {
  const {date,time}=seoulDateTime(new Date(ms))
  return date+' '+time+':'+String(new Date(ms).getUTCSeconds()).padStart(2,'0')
}
export function FocusIntervals({marks,end}:{marks:number[];end:number}) {
  const elapsed=end-marks[0], focused=focusedTime(marks,end)
  return <details><summary>측정 상세 · 집중 {duration(focused)}</summary>
    <p>전체 {duration(elapsed)} · 중단 {duration(elapsed-focused)} · 중단 {Math.floor(marks.length/2)}회</p>
    <ol>{marks.map((start,i)=><li key={i}>{i%2?'중단':'집중'} · {stamp(start)} – {stamp(marks[i+1]??end)}</li>)}</ol>
  </details>
}
