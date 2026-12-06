import {getTimelineSegments, type Block} from './block'
import {isTravelBlock} from './blockDetails'
import {placeKey} from './recordSuggestions'

export const routeLink = '이동 연결'
export const detached = '해제'
type Interval = Pick<Block,'startDate'|'startTime'|'endDate'|'endTime'>

export function matchingRoute(routes:Block[], activity:Interval, exclude?:string){
  const start=activity.startDate+'T'+activity.startTime, end=activity.endDate+'T'+activity.endTime
  if(start.length!==16 || end.length!==16 || end<start)return
  const overlaps=routes.filter(route=>{
    if(route.id===exclude)return false
    const from=route.startDate+'T'+route.startTime, to=route.endDate+'T'+route.endTime
    return from<to && from<=end && (from<end || start===end) && start<to
  })
  if(overlaps.length!==1)return
  const route=overlaps[0]
  if(route.startDate+'T'+route.startTime<=start && end<=route.endDate+'T'+route.endTime)return route
}

export function withRouteContext(blocks:Block[]){
  const routes=blocks.filter(isTravelBlock)
  return blocks.map(block=>{
    const id=block.details?.[routeLink]
    if(!id || id===detached || isTravelBlock(block) || block.place || block.placeId)return block
    const route=matchingRoute(routes,block)
    return route?.id===id ? {...block, duringRoute:route} : block
  })
}

export function dayPlaceIntervals(blocks:Block[],day:string){
  const stays:{key:string; start:string; end:string; blocks:Block[]; route:boolean; conflict:boolean; lane:number; columns:number}[]=[]
  const latest=new Map<string,typeof stays[number]>()
  for(const segment of getTimelineSegments(blocks,day)){
    const {block,start,end}=segment, route=isTravelBlock(block)
    const key=route?'route:'+block.id:placeKey(block.placeId,block.place)
    if(!key || block.duringRoute)continue
    const prev=latest.get(key)
    if(prev && start<=prev.end){
      prev.end=prev.end>end?prev.end:end
      prev.blocks.push(block)
    }else{
      const stay={key,start,end,blocks:[block],route,conflict:false,lane:0,columns:1}
      stays.push(stay)
      latest.set(key,stay)
    }
  }
  let group:typeof stays=[], active:typeof stays=[], columns=0
  function finish(){for(const stay of group)stay.columns=columns}
  for(const stay of stays){
    active=active.filter(other=>other.end>stay.start || other.start===stay.start)
    if(!active.length){finish();group=[];columns=0}
    const lanes=new Set(active.map(other=>other.lane))
    while(lanes.has(stay.lane))stay.lane++
    for(const other of active){
      if(!stay.route && !other.route && stay.end>other.start && other.end>stay.start)
        stay.conflict=other.conflict=true
    }
    columns=Math.max(columns,stay.lane+1)
    active.push(stay);group.push(stay)
  }
  finish()
  return stays
}

// A visit can continue across midnight beyond the slice visible on Day.
export function visitMembers(blocks:Block[],member:Block):Block[]{
  const key=placeKey(member.placeId,member.place)
  const rows=blocks.filter(b=>!isTravelBlock(b) && !b.duringRoute && placeKey(b.placeId,b.place)===key)
    .sort((a,b)=>(a.startDate+a.startTime).localeCompare(b.startDate+b.startTime))
  let group:Block[]=[],end=''
  for(const b of rows){
    if(b.startDate+b.startTime>end){
      if(group.some(row=>row.id===member.id))return group
      group=[]
    }
    group.push(b)
    if(b.endDate+b.endTime>end)end=b.endDate+b.endTime
  }
  return group
}
