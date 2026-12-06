import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { app } from '../src/app.ts'

test('Planner·아카이브 API 인증과 사용자별 저장 계약', async t => {
  const id = '11111111-1111-4111-8111-111111111111'
  const synthetic = { 'Bearer token-a': 'user-a', 'Bearer token-b': 'user-b' }
  const stored = new Map()
  const upstream = createServer(async (request, response) => {
    const userId = synthetic[request.headers.authorization]
    const url = new URL(request.url, 'http://localhost')
    const json = (code, data) => response.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(data))
    if (url.pathname === '/auth/v1/user') return userId ? json(200, { id: userId }) : json(401, {})
    assert.equal(request.headers.apikey, 'sb_publishable_fixture')
    const key = url.pathname
    const old = stored.get(key)
    if (request.method !== 'POST') assert.equal(url.searchParams.get('user_id'), `eq.${userId}`)
    if (request.method === 'GET') return json(200, old?.user_id === userId ? [old] : [])
    if (request.method !== 'POST' && (old?.user_id !== userId || url.searchParams.get('id') !== `eq.${id}`)) return json(200, [])
    if (request.method === 'DELETE') { stored.delete(key); return json(200, [old]) }
    const parts = []
    for await (const chunk of request) parts.push(chunk)
    const data = JSON.parse(Buffer.concat(parts))
    assert.equal(Object.hasOwn(data, 'user_id'), false)
    if (key.endsWith('/archive_links')) return json(409, { message: 'foreign key details' })
    const row = { ...old, ...data, user_id: userId, id }
    stored.set(key, row)
    return json(200, [row])
  })
  upstream.listen(0, '127.0.0.1')
  await once(upstream, 'listening')
  t.after(() => upstream.close())
  process.env.SUPABASE_URL = `http://127.0.0.1:${upstream.address().port}`
  process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_fixture'
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())

  const request = (path, token, method = 'GET', body) => fetch(
    `http://127.0.0.1:${server.address().port}/api/workspace/${path}`, {
      method, headers: { ...(token && { Authorization: `Bearer ${token}` }), 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    },
  )
  const plan = { kind: 'activity', title: '합성 활동', day: '2026-12-04', start_time: '09:00', end_time: '10:00' }
  assert.equal((await request('plans')).status, 401)
  assert.equal((await request('plans', 'token-a', 'POST', { ...plan, user_id: 'user-b' })).status, 400)
  assert.equal((await request('plans', 'token-a', 'POST', { ...plan, day: '2026-02-30' })).status, 400)
  assert.equal((await request('plans', 'token-a', 'POST', { ...plan, end_time: '08:00' })).status, 400)
  const added = await request('plans', 'token-a', 'POST', plan)
  assert.equal(added.status, 201)
  assert.deepEqual(await added.json(), [{ ...plan, id }])
  assert.deepEqual(await (await request('plans', 'token-b')).json(), [])
  assert.equal((await request(`plans/${id}`, 'token-b', 'PATCH', { ...plan, done: true })).status, 404)
  assert.equal((await request(`plans/${id}`, 'token-b', 'DELETE')).status, 404)
  assert.equal((await request(`plans/${id}`, 'token-a', 'PATCH', { ...plan, done: true })).status, 200)
  assert.equal((await request('archives', 'token-a', 'POST', { kind: 'travel', title: '합성 여행' })).status, 201)
  assert.equal((await request('notes', 'token-a', 'POST', { archive_id: id, title: '합성 노트', content: '합성 본문' })).status, 201)
  const note = {archive_id:id,title:'작업 일지',content:'첫 글',anchor_link_id:id,placement:'before',record_date:'2026-12-05'}
  const path = 'notes/'+id
  assert.equal((await request('notes', 'token-a', 'POST', note)).status, 201)
  const edited = await request(path, 'token-a', 'PATCH', {content:'보완한 글',anchor_link_id:id,placement:'after'})
  assert.equal(edited.status, 200)
  assert.deepEqual(await edited.json(), [{...note,id,content:'보완한 글',placement:'after'}])
  for (const patch of [{}, {archive_id:id}, {placement:'after'}, {anchor_link_id:id},
    {anchor_link_id:id,placement:'middle'}, {record_date:'2026-02-30'}, {display_at:null}, {user_id:'user-b'}]) {
    assert.equal((await request(path,'token-a','PATCH',patch)).status,400)
  }
  assert.equal((await request(path,undefined,'PATCH',{title:'x'})).status,401)
  assert.deepEqual(await (await request('notes','token-b')).json(),[])
  assert.equal((await request(path,'token-b','PATCH',{title:'x'})).status,404)
  assert.equal((await request(path,'token-b','DELETE')).status,404)
  assert.equal((await request(path,'token-a','DELETE')).status,204)
  assert.equal((await request('groups','token-a','POST',{title:'작업 그룹'})).status,201)
  assert.equal((await request('groups/'+id,'token-b','PATCH',{title:'타인 그룹'})).status,404)
  assert.equal((await request('groups/'+id,'token-b','DELETE')).status,404)
  assert.equal((await request('groups/'+id,'token-a','PATCH',{title:'  '})).status,400)
  const renamed=await request('groups/'+id,'token-a','PATCH',{title:'보관 그룹'})
  assert.equal(renamed.status,200)
  assert.deepEqual(await renamed.json(),[{id,title:'보관 그룹'}])
  assert.equal((await request('groups/'+id,'token-a','DELETE')).status,204)
  const deniedLink = await request('links', 'token-b', 'POST', { archive_id: id, block_id: id })
  assert.equal(deniedLink.status, 400)
  assert.doesNotMatch(await deniedLink.text(), /foreign key/)
  assert.equal((await request(`plans/${id}`, 'token-a', 'DELETE')).status, 204)
})
