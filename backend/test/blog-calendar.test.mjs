import assert from 'node:assert/strict'
import {once} from 'node:events'
import {createServer} from 'node:http'
import {test} from 'node:test'
import {app} from '../src/app.ts'

test('달력은 요청한 기간의 본인 Blog 제목과 별표만 조회한다',async t=>{
  const storage=createServer((req,res)=>{
    const user=req.headers.authorization==='Bearer fixture-a'?'a':'b'
    if(req.url==='/auth/v1/user')return res.end(JSON.stringify({id:user}))
    const url=new URL(req.url,'http://localhost')
    assert.equal(url.pathname,'/rest/v1/blog_days')
    assert.equal(url.searchParams.get('user_id'),'eq.'+user)
    assert.equal(url.searchParams.get('select'),'day,title,starred')
    assert.deepEqual(url.searchParams.getAll('day'),['gte.2026-12-01','lte.2026-12-31'])
    res.end(JSON.stringify([{day:'2026-12-02',title:user,starred:true}]))
  }).listen(0,'127.0.0.1')
  await once(storage,'listening')
  t.after(()=>storage.close())
  process.env.SUPABASE_URL='http://127.0.0.1:'+storage.address().port
  process.env.SUPABASE_PUBLISHABLE_KEY='sb_publishable_fixture'
  const server=app.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const path='http://127.0.0.1:'+server.address().port+'/api/blog/calendar?from=2026-12-01&to='
  assert.equal((await fetch(path+'2026-12-31')).status,401)
  for(const user of ['a','b']){
    const headers={Authorization:'Bearer fixture-'+user}
    assert.equal((await fetch(path+'2027-03-01',{headers})).status,400)
    const response=await fetch(path+'2026-12-31',{headers})
    assert.equal(response.status,200)
    assert.deepEqual(await response.json(),[{day:'2026-12-02',title:user,starred:true}])
  }
})
