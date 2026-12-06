import type {Block} from './block'
import {endpoints} from './blockDetails'
import {PlaceLabel} from './PlaceLabel'
import {PixelIcon} from './PixelIcon'

export function TravelRoute({block, vertical = false, compact = false, time, timeline = false, duration = 0}: {block:Block; vertical?:boolean; compact?:boolean; time?:string; timeline?:boolean; duration?:number}){
  const details=block.details??{}
  const [from,to]=endpoints.map(side=>details[side]||details[side+' ID']
    ? <PlaceLabel id={details[side+' ID']} alias={details[side]}/> : side+' 미정')
  const mode=details['이동 수단 기타']||details['이동 수단']
  const vehicle = ({'도보':'walk','자전거':'bike','버스':'bus','지하철':'train','기차':'train','자동차':'car','택시':'car'} as Record<string,string>)[details['이동 수단']] ?? 'move'
  const elapsed = [duration >= 60 && Math.floor(duration/60)+'시간', duration%60 > 0 && duration%60+'분'].filter(Boolean).join(' ')
  if(timeline) return <span className="timeline-journey">
    <span className="journey-place"><i aria-hidden="true"/><span>{from}</span></span>
    <span className="journey-middle"><span className="journey-direction" aria-hidden="true"/>
      {(mode || elapsed) && <span className="journey-detail">
        {mode && <span><PixelIcon name={vehicle}/>{mode}</span>}
        {elapsed && <small>{elapsed}</small>}
      </span>}
    </span>
    <span className="journey-place"><i aria-hidden="true"/><span>{to}</span></span>
  </span>
  if (vertical) return <span className="pixel-route" data-compact={compact || undefined}>
    <span className="pixel-route__end"><span className="pixel-route__point" aria-hidden="true" /><span>{from}</span></span>
    <span className="pixel-route__end"><span className="pixel-route__point" aria-hidden="true" /><span>{to}</span></span>
    {(mode || time) && <span className="pixel-route__meta">
      {mode && <span><PixelIcon name="move" />{mode}</span>}{time && <small>{time}</small>}
    </span>}
  </span>
  return <>{from} → {to}{mode && ' · '+mode}</>
}

export function DuringRoute({block}:{block:Block}){
  return block.duringRoute ? <span>이동 중 · <TravelRoute block={block.duringRoute}/></span> : null
}
