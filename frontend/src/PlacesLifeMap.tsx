import {useContext,useEffect,useEffectEvent,useRef,useState} from 'react'
import {loadGoogleMap} from './googleMap'
import {PlacesAuth,subscribePlace,type PlaceDetails} from './placesApi'

export type LifeMapPlace = {id:string;name:string;visits:number}
type Sdk = Awaited<ReturnType<typeof loadGoogleMap>>
type MapPoint = LifeMapPlace & {position:NonNullable<PlaceDetails['position']>}

export function PlacesLifeMap({places,selectedId,sessionToken,fitRequest,onSelect}:{
  places:LifeMapPlace[];selectedId:string|null;sessionToken?:string;fitRequest:number;onSelect:(place:LifeMapPlace)=>void
}) {
  const token=useContext(PlacesAuth)
  const host=useRef<HTMLDivElement>(null)
  const mapRef=useRef<InstanceType<Sdk['Map']>|null>(null)
  const [sdk,setSdk]=useState<Sdk>()
  const [mapError,setMapError]=useState('')
  const [results,setResults]=useState<Record<string,PlaceDetails|null>>({})
  const resolved=useRef(new Map<string,PlaceDetails|null>())
  const ids=JSON.stringify(places.map(place=>place.id).sort())
  const recorded=selectedId && places.some(place=>place.id===selectedId)
  const searchedId=recorded ? null : selectedId
  const select=useEffectEvent((place:LifeMapPlace)=>onSelect(place))

  useEffect(()=>{
    let active=true
    let timer:ReturnType<typeof setTimeout>|undefined
    const releases:(()=>void)[]=[]
    const pending=(JSON.parse(ids) as string[]).filter(id=>!resolved.current.has(id))
    async function loadBatch() {
      const requests=pending.splice(0,40)
      // Leave part of the existing per-minute allowance available for interactive searches.
      for(let offset=0;offset<requests.length && active;offset+=4){
        await Promise.all(requests.slice(offset,offset+4).map(async id=>{
          const subscription=subscribePlace(token,id,undefined,true)
          releases.push(subscription.release)
          const detail=await subscription.promise.catch(()=>null)
          if(!active)return
          resolved.current.set(id,detail)
          setResults(previous=>({...previous,[id]:detail}))
        }))
      }
      if(active && pending.length)timer=setTimeout(loadBatch,60000)
    }
    if(token && pending.length)void loadBatch()
    return ()=>{active=false;clearTimeout(timer);releases.forEach(release=>release())}
  },[ids,token])

  useEffect(()=>{
    if(!token || !searchedId || resolved.current.has(searchedId))return
    let active=true
    const subscription=subscribePlace(token,searchedId,sessionToken,true)
    subscription.promise.catch(()=>null).then(detail=>{
      if(!active)return
      resolved.current.set(searchedId,detail)
      setResults(previous=>({...previous,[searchedId]:detail}))
    })
    return ()=>{active=false;subscription.release()}
  },[searchedId,sessionToken,token])

  const pointData=JSON.stringify([...places,...(selectedId && !places.some(place=>place.id===selectedId)
    ? [{id:selectedId,name:'',visits:0}] : [])].flatMap(place=>{
      const detail=Object.hasOwn(results,place.id) ? results[place.id] : undefined
      return detail?.position ? [{...place,name:place.name || detail.name,position:detail.position}] : []
    }))
  const hasPoints=pointData!=='[]'

  useEffect(()=>{
    if(!hasPoints)return
    let active=true
    const denied=()=>{if(active)setMapError('Google 지도 키 인증에 실패했어요.')}
    window.addEventListener('b-lock-map-denied',denied)
    loadGoogleMap().then(value=>{if(active)setSdk(value)},error=>{if(active)setMapError(error.message)})
    return ()=>{active=false;window.removeEventListener('b-lock-map-denied',denied)}
  },[hasPoints])

  useEffect(()=>{
    if(!sdk || !host.current || !hasPoints || mapError)return
    const points=JSON.parse(pointData) as MapPoint[]
    const map=mapRef.current ?? new sdk.Map(host.current,{
      center:points[0].position,zoom:15,mapId:import.meta.env.VITE_GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID',
      zoomControl:true,streetViewControl:false,mapTypeControl:false,fullscreenControl:false,gestureHandling:'cooperative',
    })
    mapRef.current=map
    const pins=points.map(point=>{
      const label=document.createElement('span')
      label.className='life-map-pin'
      label.dataset.selected=String(point.id===selectedId)
      label.textContent=point.visits ? String(point.visits) : '⌖'
      const pin=new sdk.marker.AdvancedMarkerElement({map,position:point.position,content:label,
        title:point.name+(point.visits ? ' · '+point.visits+'회 방문' : ''),zIndex:point.id===selectedId ? 1000 : undefined})
      const listener=pin.addListener('click',()=>select(point))
      return ()=>{listener.remove();pin.map=null}
    })
    if(selectedId){
      const point=points.find(point=>point.id===selectedId)
      if(point)map.setCenter(point.position)
    }else if(points.length===1){
      map.setCenter(points[0].position)
      map.setZoom(15)
    }else{
      const bounds=new sdk.LatLngBounds()
      points.forEach(point=>bounds.extend(point.position))
      map.fitBounds(bounds,52)
    }
    return ()=>pins.forEach(remove=>remove())
  },[sdk,pointData,selectedId,fitRequest,hasPoints,mapError])

  const requestedIds=[...new Set([...places.map(place=>place.id),...(selectedId ? [selectedId] : [])])]
  const failures=requestedIds.filter(id=>Object.hasOwn(results,id) && results[id]===null).length
  const pending=requestedIds.some(id=>!Object.hasOwn(results,id))
  const status=mapError || (!requestedIds.length ? '지도에 표시할 Google 장소 기록이 없어요.'
    : pending ? '장소 좌표를 불러오는 중…'
    : failures ? '장소 좌표를 가져오지 못했어요. 아래 목록에서 기록을 확인할 수 있어요.'
    : !hasPoints ? '조회된 장소에 지도 좌표가 없어요.'
    : !sdk ? 'Google 지도를 불러오는 중…' : '')
  return <>
    <div ref={host} className="life-map-canvas" aria-label="방문 장소 Google 지도" hidden={!hasPoints || !sdk || !!mapError}/>
    {status && <p className="life-map-status" role="status">{status}</p>}
  </>
}
