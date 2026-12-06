import type {Block,BlockInput} from './block'

export const legacyNotes=['경험','학습 내용','작업 내용','독서 노트','운동 종류','수면 및 휴식']
export const memoFlag='메모 통합 완료'
export const endpoints=['출발지','도착지'] as const
export type Endpoint=typeof endpoints[number]
export const transportModes=['도보','자전거','버스','지하철','자동차','택시','기차','기타']
type Details=Record<string,string>

export function combinedMemo(memo:string|null|undefined,details:Details={}){
  if(details[memoFlag])return memo??null
  let result=memo??''
  const seen=new Set([result.trim(),...result.split('\n').map(line=>line.trim())])
  for(const key of legacyNotes){
    const value=details[key]?.trim()
    if(!value || seen.has(value) || result.includes(key+' · '+value))continue
    result+=(result?'\n':'')+key+' · '+value
    seen.add(value)
  }
  return result||null
}

export function visibleDetails(details:Details={}){
  return Object.entries(details).filter(([key,value])=>value && !legacyNotes.includes(key) &&
    key!=='자동 연결 여행' && key!=='여행 연결 선택' && key!=='이동 연결' && key!==memoFlag && key!=='일반 활동 카테고리' && key!=='일반 활동 유형' && key!=='이동 선택' && !endpoints.some(side=>key===side+' ID'))
}
export function isExercise(block?:Partial<BlockInput>){
  if(block?.category==='self-care' && block.details?.['운동 여부']){
    return block.details['운동 여부']==='운동'
  }
  return block?.activityType==='운동' || !!block?.details?.['운동 종류']
}

export function isTravelBlock(block?:Partial<BlockInput>){
  if(block?.details?.['이동 선택']==='해제')return false
  return block?.activityType==='이동' || endpoints.some(side=>block?.details?.[side] || block?.details?.[side+' ID']) || !!block?.details?.['이동 수단']
}

// 가장 가까운 시간 경계만 본다. 장소가 없는 이웃을 건너뛰어 먼 장소로 채우지 않는다.
export function adjacentPlace(history:Block[],id:string|undefined,start:string,end:string,side:Endpoint){
  const previous=side==='출발지'
  if(start.length!==16 || end.length!==16 || start>end)return
  const others=history.filter(b=>b.id!==id)
  const from=(b:Block)=>b.startDate+'T'+b.startTime
  const to=(b:Block)=>b.endDate+'T'+b.endTime
  if(others.some(b=>from(b)<end && to(b)>start))return
  const eligible=others.filter(b=>previous?to(b)<=start:from(b)>=end)
  const times=eligible.map(previous?to:from).sort()
  const boundary=previous?times.at(-1):times[0]
  const neighbors=eligible.filter(b=>(previous?to(b):from(b))===boundary)
  if(neighbors.length!==1)return
  const neighbor=neighbors[0]
  if(isTravelBlock(neighbor)||(!neighbor.place && !neighbor.placeId))return
  return {name:neighbor.place,id:neighbor.placeId??''}
}
