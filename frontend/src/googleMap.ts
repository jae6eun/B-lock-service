import type {Position} from './placesApi'

type Bounds = {extend(position:Position):void}
type PreviewMap = {setCenter(position:Position):void; setZoom(zoom:number):void; fitBounds(bounds:Bounds,padding:number):void}
type Pin = {map:PreviewMap|null; position:Position; addListener(event:string,callback:()=>void):{remove():void}}
type MapsSdk = {
  LatLngBounds:new ()=>Bounds
  Map:new (host:HTMLElement,options:object)=>PreviewMap
  marker:{AdvancedMarkerElement:new (options:object)=>Pin}
}
declare global {
  interface Window {
    google?:{maps?:MapsSdk}
    bLockMapReady?:()=>void
    gm_authFailure?:()=>void
  }
}

let loading:Promise<MapsSdk>|undefined
let denied=false
export function loadGoogleMap() {
  if (denied) return Promise.reject(new Error('지도 키 인증 실패'))
  if (loading) return loading
  const key=import.meta.env.VITE_GOOGLE_MAPS_BROWSER_KEY
  if (!key) return Promise.reject(new Error('지도 키 미설정'))
  loading=new Promise<MapsSdk>((resolve,reject)=>{
    const script=document.createElement('script')
    const fail=()=>{
      clearTimeout(timeout)
      script.remove()
      delete window.bLockMapReady
      reject(new Error('지도 로드 실패'))
    }
    const timeout=window.setTimeout(fail,15000)
    window.gm_authFailure=()=>{
      denied=true
      window.dispatchEvent(new Event('b-lock-map-denied'))
      fail()
    }
    window.bLockMapReady=()=>{
      const sdk=window.google?.maps
      if (!sdk?.marker?.AdvancedMarkerElement) {fail();return}
      clearTimeout(timeout)
      delete window.bLockMapReady
      resolve(sdk)
    }
    const params=new URLSearchParams({key,libraries:'marker',language:'ko',region:'KR',loading:'async',callback:'bLockMapReady'})
    script.src='https://maps.googleapis.com/maps/api/js?'+params
    script.async=true
    script.onerror=fail
    document.head.append(script)
  }).catch((error:unknown)=>{loading=undefined;throw error})
  return loading
}
