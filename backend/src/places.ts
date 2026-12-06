import express from 'express'
import { requireUser } from './requireUser.ts'

export const places = express.Router()
export const validPlaceId = (id: unknown): id is string =>
  typeof id === 'string' && /^[A-Za-z0-9_-]{1,1024}$/.test(id)

const budgets = new Map<string, number>()
let minute = -1
let requests = 0
function takeRequest(user: string) {
  const now = Math.floor(Date.now() / 60000)
  if (minute !== now) {
    budgets.clear()
    requests = 0
    minute = now
  }
  const count = budgets.get(user) ?? 0
  if (count >= 60 || requests >= 240) return false
  budgets.set(user, count + 1)
  requests++
  return true
}

type Prediction = {placePrediction?: {placeId?: string; structuredFormat?: {
  mainText?: {text?: string}; secondaryText?: {text?: string}
}}}

export function requestGooglePlace(search:boolean, input:string, id:string, sessionToken:string|undefined, signal:AbortSignal, preview=false) {
  const url = new URL(search ? 'https://places.googleapis.com/v1/places:autocomplete'
    : 'https://places.googleapis.com/v1/places/' + id)
  if (!search) {
    url.searchParams.set('languageCode','ko')
    url.searchParams.set('regionCode','KR')
    if (sessionToken) url.searchParams.set('sessionToken',sessionToken)
  }
  return fetch(url, {
      method: search ? 'POST' : 'GET', redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
      headers: {'Content-Type':'application/json', 'X-Goog-Api-Key':process.env.GOOGLE_PLACES_API_KEY ?? '',
        'X-Goog-FieldMask':search ? 'suggestions.placePrediction.placeId,suggestions.placePrediction.structuredFormat'
          : 'id,displayName,formattedAddress,businessStatus,attributions' + (preview ? ',location' : '')},
      body: search ? JSON.stringify({input:input.trim(), languageCode:'ko',regionCode:'kr',
        locationBias:{rectangle:{low:{latitude:33,longitude:124.5},high:{latitude:38.7,longitude:132}}},sessionToken}) : undefined,
    })
}

places.use(requireUser)
places.post('/:action', express.json({limit:'4kb'}), async (req,res) => {
  const search = req.params.action === 'autocomplete'
  if (!search && req.params.action !== 'details') { res.sendStatus(404); return }
  const {input, id, sessionToken} = req.body ?? {}
  if ((search || sessionToken !== undefined) && (typeof sessionToken !== 'string' ||
      !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(sessionToken)) ||
      (search ? typeof input !== 'string' || !input.trim() || input.length > 200 : !validPlaceId(id))) {
    res.sendStatus(400); return
  }
  const key = process.env.GOOGLE_PLACES_API_KEY
  if (!key) { res.sendStatus(503); return }
  if (!takeRequest(res.locals.userId)) { res.set('Retry-After','60').status(429).json({code:'LOCAL_RATE_LIMIT'}); return }
  const preview = !search && req.body.preview === true
  const controller = new AbortController()
  res.once('close', () => controller.abort())
  try {
    const result = await requestGooglePlace(search,input,id,sessionToken,controller.signal,preview)
    if (!result.ok) {
      let code = 'GOOGLE_PLACE_ERROR'
      if (result.status === 429) {
        const body = await result.json().catch(()=>null)
        const error = JSON.stringify(body?.error ?? {})
        code = /per day|daily|PerDay/i.test(error) ? 'GOOGLE_DAILY_LIMIT' : 'GOOGLE_RATE_LIMIT'
      }
      res.status(result.status === 429 ? 429 : result.status === 404 ? 404 : 503)
        .json({code, upstreamStatus:result.status})
      return
    }
    const data = await result.json()
    if (search) {
      res.json({items:(data.suggestions ?? []).flatMap(({placePrediction:p}:Prediction) =>
        validPlaceId(p?.placeId) && p?.structuredFormat?.mainText?.text ?
          [{id:p.placeId,name:p.structuredFormat.mainText.text,address:p.structuredFormat.secondaryText?.text ?? ''}] : [])})
    } else {
      if (data.id !== id || !data.displayName?.text) {res.sendStatus(404);return}
      const point = data.location
      const validPoint = point && Number.isFinite(point.latitude) && Math.abs(point.latitude)<=90 &&
        Number.isFinite(point.longitude) && Math.abs(point.longitude)<=180
      res.json({...(preview && validPoint && {position:{lat:point.latitude,lng:point.longitude}}),name:data.displayName.text,address:data.formattedAddress ?? '',
        closed:data.businessStatus === 'CLOSED_PERMANENTLY',
        providers:(data.attributions ?? []).map((a:{provider?:string})=>a.provider).filter(Boolean)})
    }
  } catch { if (!res.destroyed) res.sendStatus(503) }
})
