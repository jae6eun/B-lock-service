import { createContext } from 'react'

export const PlacesAuth = createContext('')
export type Suggestion = {id:string; name:string; address:string}
export type Position = {lat:number; lng:number}
export type PlaceDetails = {position?:Position; name:string; address:string; closed:boolean; providers:string[]}

export async function placesRequest<T>(token:string, action:'autocomplete'|'details', body:object, signal:AbortSignal):Promise<T> {
  const result = await fetch('/api/places/'+action, {
    method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify(body), signal, cache:'no-store',
  })
  if (!result.ok) {
    const failure=await result.json().catch(()=>null)
    const service=action==='details'?'장소 상세 조회':'장소 검색'
    if(failure?.code==='GOOGLE_DAILY_LIMIT')throw new Error('Google '+service+' 일일 한도를 초과했어요.')
    if(failure?.code==='GOOGLE_RATE_LIMIT')throw new Error('Google '+service+' 요청 한도에 도달했어요.')
    if(failure?.code==='LOCAL_RATE_LIMIT')throw new Error('요청이 많아요. 1분 후 다시 시도하세요.')
    throw new Error(service+'에 실패했어요. 직접 입력할 수 있어요.')
  }
  return result.json()
}

// 같은 장소를 표시하는 컴포넌트끼리만 응답을 공유하고 마지막 표시가 사라지면 해제한다.
type Subscription = {
  preview:boolean; sessionToken?:string; started:boolean; users:number
  controller:AbortController; promise:Promise<PlaceDetails>
}
const displayed = new Map<string,Set<Subscription>>()
export function subscribePlace(token:string,id:string,sessionToken?:string,preview=false) {
  const key=JSON.stringify([token,id])
  const entries=displayed.get(key) ?? new Set<Subscription>()
  displayed.set(key,entries)
  let entry=Array.from(entries).find(item=>
    (!sessionToken || item.sessionToken===sessionToken || (!item.started && !item.sessionToken)) &&
    (!preview || item.preview || !item.started))
  if(!entry){
    const controller=new AbortController()
    const next:Subscription={controller,preview,sessionToken,users:0,started:false,
      promise:Promise.resolve().then(()=>{
        if(!next.users)throw new DOMException('구독 종료','AbortError')
        next.started=true
        return placesRequest<PlaceDetails>(token,'details',{id,sessionToken:next.sessionToken,preview:next.preview},controller.signal)
      })}
    entry=next
    entries.add(next)
  }
  entry.preview ||= preview
  entry.sessionToken ??= sessionToken
  entry.users++
  const current=entry
  return {promise:current.promise,release(){
    current.users--
    queueMicrotask(()=>{
      if(current.users)return
      current.controller.abort()
      entries.delete(current)
      if(!entries.size && displayed.get(key)===entries)displayed.delete(key)
    })
  }}
}
