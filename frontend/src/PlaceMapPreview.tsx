import {useContext,useEffect,useRef,useState} from 'react'
import {PlacesAuth,subscribePlace} from './placesApi'
import {loadGoogleMap} from './googleMap'

type Sdk=Awaited<ReturnType<typeof loadGoogleMap>>
export function PlaceMapPreview({id,sessionToken}:{id?:string|null;sessionToken?:string}) {
  const token=useContext(PlacesAuth)
  const host=useRef<HTMLDivElement>(null)
  const view=useRef<{map:InstanceType<Sdk['Map']>;pin:InstanceType<Sdk['marker']['AdvancedMarkerElement']>}|null>(null)
  const [result,setResult]=useState<{id:string;ok:boolean;name?:string;reason?:string}>()
  useEffect(()=>{
    if (!id) return
    let active=true
    const details=subscribePlace(token,id,sessionToken,true)
    const report=(reason:string)=>{if(active)setResult({id,ok:false,reason})}
    const failed=()=>report('Google 지도를 불러오지 못했어요.')
    window.addEventListener('b-lock-map-denied',failed)
    details.promise.then(async detail=>{
      if (!active || !host.current) return
      if (!detail.position) {report('장소 좌표가 제공되지 않았어요.');return}
      const sdk=await loadGoogleMap()
      if(!active || !host.current)return
      const position=detail.position
      if (!view.current) {
        const map=new sdk.Map(host.current,{center:position,zoom:16,mapId:import.meta.env.VITE_GOOGLE_MAPS_MAP_ID||'DEMO_MAP_ID',
          zoomControl:true,streetViewControl:false,mapTypeControl:false,fullscreenControl:false,gestureHandling:'cooperative'})
        view.current={map,pin:new sdk.marker.AdvancedMarkerElement({position,map})}
      } else {
        const {map,pin}=view.current
        map.setCenter(position);map.setZoom(16);pin.position=position;pin.map=map
      }
      setResult({id,ok:true,name:detail.name})
    },()=>{report('상세 조회에 실패해 지도 좌표를 가져오지 못했어요.')}).catch(failed)
    return ()=>{
      active=false;details.release()
      window.removeEventListener('b-lock-map-denied',failed)
      if(view.current)view.current.pin.map=null
    }
  },[id,token,sessionToken])
  const current=result?.id===id ? result : undefined
  const url=new URL('https://www.google.com/maps/search/')
  url.search=new URLSearchParams({api:'1',query:current?.name||'장소',query_place_id:id||''}).toString()
  return <div hidden={!id}>
    <div ref={host} aria-label="선택한 장소 지도" style={{height:180,display:current?.ok===false?'none':undefined,visibility:current?.ok?'visible':'hidden'}}/>
    {id && <>{!current?.ok && <small role="status">{current?current.reason:'지도를 불러오는 중…'}</small>}
      {' '}<small><a href={url.href} target="_blank" rel="noreferrer">Google Maps에서 자세히 보기</a></small></>}
  </div>
}
