export type RepeatRule={frequency:string;interval:number;weekdays:number[];until:string|null;count:number|null}

export function readRepeat(form:HTMLFormElement):RepeatRule|undefined {
  const data=new FormData(form)
  const frequency=String(data.get('repeatUnit') || data.get('repeat') || '')
  if(!frequency)return
  const until=String(data.get('until')||'') || null
  const count=Number(data.get('count')) || null
  if(!until && !count)throw new Error('반복 종료일이나 횟수를 입력하세요.')
  return {frequency,interval:Number(data.get('repeatInterval')||1),weekdays:data.getAll('weekday').map(Number),until,count}
}

export type PlanOptions={schedule:boolean;allDay?:boolean;deadline?:{day:string;time:string|null};rule?:RepeatRule}
