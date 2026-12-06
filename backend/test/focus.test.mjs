import assert from 'node:assert/strict'
import {once} from 'node:events'
import {createServer} from 'node:http'
import {test} from 'node:test'
import {app} from '../src/app.ts'

test('Focus 명령 검증과 소유자별 이력 응답',async t=>{
  const id='11111111-1111-4111-8111-111111111111'
  const upstream=createServer((req,res)=>{
    const user=req.headers.authorization==='Bearer synthetic-a'?'a':'b'
    res.setHeader('content-type','application/json')
    if(req.url==='/auth/v1/user')return res.end(JSON.stringify({id:user}))
    if(req.url==='/rest/v1/rpc/claim_focus_goal')return res.end('true')
    if(req.url.startsWith('/rest/v1/rpc/focus_command'))return res.end('{}')
    // Also exercise a mismatching owner response from the data service.
    res.end(JSON.stringify([{id,user_id:'a'}]))
  })
  upstream.listen(0,'127.0.0.1');await once(upstream,'listening')
  t.after(()=>upstream.close())
  process.env.SUPABASE_URL='http://127.0.0.1:'+upstream.address().port
  process.env.SUPABASE_PUBLISHABLE_KEY='sb_publishable_fixture'
  const server=app.listen(0,'127.0.0.1');await once(server,'listening')
  t.after(()=>server.close())
  const call=(account,body)=>fetch('http://127.0.0.1:'+server.address().port+'/api/focus',{
    method:body?'POST':'GET',headers:{...(account&&{Authorization:'Bearer synthetic-'+account}),'Content-Type':'application/json'},
    body:body&&JSON.stringify(body)
  })
  assert.equal((await call()).status,401)
  assert.deepEqual(await (await call('a')).json(),[{id}])
  assert.equal((await call('b')).status,503)
  const start={action:'start',session:id,options:{title:'산책',strict:true,target:60000}}
  assert.equal((await call('a',start)).status,204)
  assert.equal((await call('a',{...start,user_id:'b'})).status,400)
  assert.equal((await call('a',{...start,options:{...start.options,target:-1}})).status,400)
  assert.equal((await call('a',{...start,options:{...start.options,mode:'timer',target:null}})).status,400)
  assert.equal((await call('a',{...start,options:{...start.options,mode:'stopwatch'}})).status,204)
  assert.deepEqual(await (await call('a',{action:'goal',session:id,options:{}})).json(),{notify:true})

})
