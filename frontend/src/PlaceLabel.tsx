import {useContext,useEffect,useState} from 'react'
import {PlacesAuth, subscribePlace, type PlaceDetails} from './placesApi'

export function GoogleCredit() {
  return <small translate="no" className="google-credit">Google Maps</small>
}
export function PlaceLabel({id,alias='',sessionToken,preview=false,textOnly=false,tray=false}:{id?:string|null;alias?:string;sessionToken?:string;preview?:boolean;textOnly?:boolean;tray?:boolean}) {
  const token=useContext(PlacesAuth)
  const [result,setResult]=useState<{id:string;detail:PlaceDetails|null}>()
  useEffect(()=>{
    if (!id || !token) return
    let active=true
    const request=subscribePlace(token,id,sessionToken,preview)
    request.promise.then(detail=>{if(active)setResult({id,detail})}).catch(()=>{if(active)setResult({id,detail:null})})
    return ()=>{active=false;request.release()}
  },[token,id,sessionToken,preview])
  if (tray) {
    const detail = result?.id === id ? result?.detail : null
    const localLabel = alias || '장소 정보'
    if (!detail || detail.providers.length) return <span className="tray-place-name">{localLabel}</span>
    return <>
      <span className="tray-place-name tray-place-fallback">{localLabel}</span>
      {alias && <span className="tray-place-name tray-place-alias">{alias}</span>}
      <span className="tray-google">
        <span className="tray-place-name" title={detail.address}>{detail.name}{detail.closed ? ' (폐업)' : ''}</span>
        <GoogleCredit/>
      </span>
    </>
  }
  if (!id) return <>{alias}</>
  if (!result || result.id!==id) return <>{alias || '연결된 장소'}</>
  if (!result.detail) return <>{alias || '연결된 장소'}</>
  const {name,address,closed,providers}=result.detail
  const label=(alias ? alias+' · ' : '')+name+(closed?' (폐업)':'')
  if(textOnly) return <>{[label,'Google Maps',...providers].join(' · ')}</>
  return <span title={address}>{label} <GoogleCredit/>{providers.length>0 && ' · '+providers.join(', ')}</span>
}
