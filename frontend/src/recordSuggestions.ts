import type {Block} from './block'

export const normalize = (value:string) => value.trim().normalize('NFC').toLocaleLowerCase('ko')
export function recentRecords(blocks:Block[]) {
  return [...blocks].sort((a,b)=>
    (b.startDate+b.startTime).localeCompare(a.startDate+a.startTime) || b.id.localeCompare(a.id))
}

export function placeKey(id:string|null|undefined, name:string) {
  return id ? 'id:'+id : normalize(name) ? 'text:'+normalize(name) : ''
}

function menuSet(names:string[]) {
  return JSON.stringify([...new Set(names.map(normalize).filter(Boolean))].sort())
}

export function mealSuggestions(recent:Block[], id:string|null, place:string, menus:string) {
  const key=placeKey(id,place)
  const visits=key ? recent.filter(b=>placeKey(b.placeId,b.place)===key) : []
  const selected=menuSet(menus.split(','))
  const prices=selected==='[]' ? [] : visits.flatMap(b=>
    typeof b.amountKrw==='number' && Number.isSafeInteger(b.amountKrw) && menuSet(b.menus??[])===selected ? [String(b.amountKrw)] : [])
  return {menus:[...visits.flatMap(b=>b.menus??[]),...recent.flatMap(b=>b.menus??[])],prices}
}
