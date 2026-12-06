import assert from 'node:assert/strict'
import { once } from 'node:events'
import { test } from 'node:test'
import { app } from '../src/app.ts'

test('Places 인증·검색·상세·한도와 Google 요청 경계', async t => {
  const realFetch = globalThis.fetch
  process.env.SUPABASE_URL='https://auth.invalid'
  process.env.SUPABASE_PUBLISHABLE_KEY='sb_publishable_fixture'
  process.env.GOOGLE_PLACES_API_KEY='fixture'
  const calls=[]
  globalThis.fetch=async(url,options)=>{
    if(new URL(url).hostname==='auth.invalid')return Response.json({id:'fixture-user'})
    assert.equal(new URL(url).hostname,'places.googleapis.com')
    assert.equal(options.headers['X-Goog-Api-Key'],'fixture')
    assert.equal(options.headers.Authorization,undefined)
    calls.push({url,options})
    if(options.method==='POST'){
      const body=JSON.parse(options.body)
      if(body.input==='한도')return new Response(null,{status:429})
      return Response.json({suggestions:[{placePrediction:{placeId:'abc',structuredFormat:{
        mainText:{text:'합성 장소'},secondaryText:{text:'합성 주소'}}}}]})
    }
    if(url.pathname.endsWith('/limited'))return Response.json({error:{status:'RESOURCE_EXHAUSTED',details:[{metadata:{quota_limit:'RequestsPerDayPerProject'}}]}},{status:429})
    return Response.json({location:{latitude:37.28,longitude:127.04},id:'abc',displayName:{text:'합성 장소'},businessStatus:'CLOSED_PERMANENTLY',attributions:[{provider:'합성 제공자'}]})
  }
  const server=app.listen(0,'127.0.0.1')
  t.after(()=>{globalThis.fetch=realFetch;server.close()})
  await once(server,'listening')
  const post=(route,body,auth=true)=>realFetch('http://127.0.0.1:'+server.address().port+'/api/places/'+route,{
    method:'POST',headers:{'Content-Type':'application/json',...(auth&&{Authorization:'Bearer fixture'})},body:JSON.stringify(body)})
  const sessionToken=crypto.randomUUID()
  assert.equal((await post('autocomplete',{input:'장소',sessionToken},false)).status,401)
  assert.equal((await post('details',{id:'../secret'})).status,400)
  assert.equal(calls.length,0)
  const response=await post('autocomplete',{input:'장소',sessionToken})
  assert.deepEqual((await response.json()).items,[{id:'abc',name:'합성 장소',address:'합성 주소'}])
  assert.equal(response.headers.get('cache-control'),'no-store')
  const details=await (await post('details',{id:'abc',sessionToken})).json()
  assert.equal(details.closed,true)
  assert.deepEqual(details.providers,['합성 제공자'])
  assert.equal(JSON.parse(calls[0].options.body).sessionToken,calls[1].url.searchParams.get('sessionToken'))
  assert.equal(details.position,undefined)
  assert.ok(!calls[1].options.headers['X-Goog-FieldMask'].includes('location'))
  const preview=await (await post('details',{id:'abc',preview:true})).json()
  assert.deepEqual(preview.position,{lat:37.28,lng:127.04})
  assert.ok(calls[2].options.headers['X-Goog-FieldMask'].includes('location'))
  assert.equal(calls[2].url.pathname,'/v1/places/abc')
  assert.equal(calls[2].options.headers['X-Goog-FieldMask'],'id,displayName,formattedAddress,businessStatus,attributions,location')
  const limited=await post('details',{id:'limited',preview:true})
  assert.equal(limited.status,429)
  assert.deepEqual(await limited.json(),{code:'GOOGLE_DAILY_LIMIT',upstreamStatus:429})
  assert.ok(calls.every(c=>c.options.headers['X-Goog-FieldMask']))
  assert.equal((await post('autocomplete',{input:'한도',sessionToken})).status,429)
})
