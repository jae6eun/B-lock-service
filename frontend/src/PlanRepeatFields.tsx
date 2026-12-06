import {useState} from 'react'

export default function PlanRepeatFields(){
  const [mode,setMode]=useState('')
  const [unit,setUnit]=useState('weekly')
  const units={daily:'매일',weekly:'매주',monthly:'매월',yearly:'매년'}
  const options=Object.entries(units).map(([key,label])=><option key={key} value={key}>{label}</option>)
  return <fieldset><legend>반복 설정</legend>
    <label>반복<select name="repeat" value={mode} onChange={e=>setMode(e.target.value)}>
      <option value="">없음</option>{options}<option value="custom">사용자 지정</option>
    </select></label>
    {mode==='custom' && <><label>반복 단위<select name="repeatUnit" value={unit} onChange={e=>setUnit(e.target.value)}>{options}</select></label>
      <label>간격<input name="repeatInterval" type="number" min="1" max="100" defaultValue="1" required/></label></>}
    {(mode==='weekly' || mode==='custom' && unit==='weekly') && <fieldset><legend>반복 요일</legend>
      {Array.from('월화수목금토일',(day,i)=><label key={day}><input name="weekday" type="checkbox" value={i+1}/>{day}</label>)}</fieldset>}
    {mode && <><label>반복 종료일<input name="until" type="date"/></label>
      <label>반복 횟수<input name="count" type="number" min="1" max="1000"/></label></>}
  </fieldset>
}
