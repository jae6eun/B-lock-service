import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { app } from '../src/app.ts'

test('Block API와 합성 Supabase 계약', async t => {
  const users = { 'Bearer token-a': 'user-a', 'Bearer token-b': 'user-b' }
  const blockId = number => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`
  const rows = []
  let fail
  let dataCalls = 0
  const upstream = createServer(async (request, response) => {
    assert.equal(request.headers.apikey, 'sb_publishable_fixture')
    const userId = users[request.headers.authorization]
    const url = new URL(request.url, 'http://localhost')
    const reply = (status, body) => response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body))
    if (!userId) return reply(401, {})
    if (url.pathname === '/auth/v1/user') return reply(200, { id: userId })

    if (url.pathname === '/rest/v1/rpc/block_deletion') {
      let raw = ''
      for await (const chunk of request) raw += chunk
      const {target, undo} = JSON.parse(raw)
      if (fail === 'missing-deletion-rpc') return reply(404, {code:'PGRST202', message:'private storage detail'})
      if (fail === 'bad-deletion-response') return reply(200, {error:'unexpected shape'})
      const row = rows.find(row => row.id === target && row.user_id === userId)
      if (!row) return reply(400, {code:'P0002'})
      if (undo && !row.delete_after) return reply(400, {code:'22023'})
      const deadline = row.delete_after ?? '2026-12-02T14:30:08Z'
      row.delete_after = undo ? null : deadline
      return reply(200, deadline)
    }
    if (url.pathname === '/rest/v1/rpc/save_block_context') {
      let raw = ''
      for await (const chunk of request) raw += chunk
      const {fields} = JSON.parse(raw)
      const row = { ...fields, id: blockId(10), user_id: userId, details: {},
        archive_links: [], block_sources: [{session_id: fields.source.session, plan_id: null,
          focused_ms: 319, snapshot: {plan: blockId(12)}}] }
      rows.push(row)
      return reply(200, [{...row, block_sources: []}])
    }
    assert.equal(url.pathname, '/rest/v1/blocks')
    assert.match(url.searchParams.get('select'), /amount_krw::text/)
    dataCalls++
    if (fail === 'foreign-row') return reply(200, [rows[0]])
    if (fail) return reply(fail, { message: 'internal fixture details' })
    if (request.method === 'POST') {
      assert.equal(request.headers.prefer, 'return=representation')
      let raw = ''
      for await (const chunk of request) raw += chunk
      const payload = JSON.parse(raw)
      assert.equal('user_id' in payload, false)
      assert.equal('id' in payload, false)
      const row = { ...payload, id: blockId(rows.length + 1), user_id: userId,
        amount_krw: payload.amount_krw === null ? null : String(payload.amount_krw) }
      rows.push(row)
      return reply(201, [row])
    }
    assert.equal(url.searchParams.get('user_id'), `eq.${userId}`)
    if (request.method === 'PATCH' || request.method === 'DELETE') {
      assert.equal(request.headers.prefer, 'return=representation')
      const index = rows.findIndex(row => row.user_id === userId && url.searchParams.get('id') === `eq.${row.id}`)
      if (index === -1) return reply(200, [])
      if (request.method === 'DELETE') return reply(200, rows.splice(index, 1))
      let raw = ''
      for await (const chunk of request) raw += chunk
      const patch = JSON.parse(raw)
      assert.equal('user_id' in patch, false)
      Object.assign(rows[index], patch)
      return reply(200, [rows[index]])
    }
    if (url.searchParams.has('id')) {
      return reply(200, rows.filter(row => row.user_id === userId && url.searchParams.get('id') === 'eq.' + row.id))
    }
    assert.equal(url.searchParams.get('order'), 'starts_at.asc,id.asc')
    const offset = Number(url.searchParams.get('offset'))
    const limit = Number(url.searchParams.get('limit'))
    reply(200, rows.filter(row => row.user_id === userId && !row.delete_after).slice(offset, offset + limit))
  })
  upstream.listen(0, '127.0.0.1')
  await once(upstream, 'listening')
  t.after(() => upstream.close())
  process.env.SUPABASE_URL = `http://127.0.0.1:${upstream.address().port}`
  process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_fixture'

  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const base = `http://127.0.0.1:${server.address().port}/api/blocks`
  const payload = {
    place: '합성 장소', startsAt: '2026-12-02T23:30+09:00', endsAt: '2026-12-03T00:30+09:00',
    startIsEstimated: true, endIsEstimated: false, people: ['가람', '나래'], menus: ['차', '빵'], amountKrw: 0,
  }
  const call = (token, body, query = '', method = body === undefined ? 'GET' : 'POST') => fetch(base + query, {
    method,
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

  await t.test('인증 및 입력 오류는 Data API 요청 전에 거부', async () => {
    assert.equal((await call(null)).status, 401)
    assert.equal((await call(null, payload)).status, 401)
    assert.equal((await call('invalid', payload)).status, 401)
    for (const invalid of [
      { userId: 'user-b' }, { user_id: 'user-b' }, { id: 'existing-id' }, { place: ' ' },
      { startsAt: '2026-02-30T23:30+09:00' }, { startsAt: '2026-12-02T23:30' },
      { startsAt: '2026-12-02T23:30:30+09:00' }, { endsAt: '2026-12-02T22:00+09:00' },
      { endIsEstimated: null }, { amountKrw: -1 }, { amountKrw: 0.5 }, { people: [''] },
    ]) assert.equal((await call('token-a', { ...payload, ...invalid })).status, 400)
    assert.equal((await call('token-a', '{broken')).status, 400)
    assert.equal((await call('token-a', { ...payload, memo: 'a'.repeat(110_000) })).status, 413)
    assert.equal((await call('token-a', undefined, '?userId=user-b')).status, 400)
    assert.equal((await call('token-a', undefined, '?limit=101')).status, 400)
    assert.equal(dataCalls, 0)
  })

  await t.test('A/B의 기록 격리와 입력값 보존', async () => {
    const a = await call('token-a', payload)
    assert.equal(a.status, 201)
    assert.equal(a.headers.get('cache-control'), 'no-store')
    const { block: blockA } = await a.json()
    assert.deepEqual(blockA, {
      ...payload, id: blockId(1), activityName: null, memo: null, category: null,
      startsAt: '2026-12-02T14:30:00.000Z', endsAt: '2026-12-02T15:30:00.000Z',
    })
    assert.deepEqual(await (await call('token-b')).json(), { blocks: [] })
    const b = await call('token-b', {
      ...payload, startsAt: blockA.startsAt, endsAt: blockA.endsAt, amountKrw: undefined,
    })
    assert.equal(b.status, 201)
    const { block: blockB } = await b.json()
    assert.equal(blockB.amountKrw, null)
    assert.deepEqual(await (await call('token-a')).json(), { blocks: [blockA] })
    assert.deepEqual(await (await call('token-b', undefined, '?limit=1&offset=0')).json(), { blocks: [blockB] })
    assert.deepEqual(await (await call('token-b', undefined, '?limit=1&offset=1')).json(), { blocks: [] })
  })

  await t.test('타인 행이나 Data API 내부 오류는 노출되지 않음', async () => {
    for (const [failure, status] of [['foreign-row', 503], [401, 401], [403, 403], [500, 503]]) {
      fail = failure
      const response = await call('token-b')
      assert.equal(response.status, status)
      const body = await response.json()
      assert.deepEqual(Object.keys(body), ['error'])
      assert.doesNotMatch(body.error, /internal fixture details/)
    }
  })

  await t.test('수정·삭제 인증, 소유권, 입력 검증 및 원본 ID 보존', async () => {
    fail = undefined
    const path = `/${blockId(1)}`
    assert.equal((await call(null, payload, path, 'PATCH')).status, 401)
    assert.equal((await call(null, undefined, path, 'DELETE')).status, 401)
    assert.equal((await call('token-a', payload, '/invalid', 'PATCH')).status, 400)
    assert.equal((await call('token-a', { ...payload, user_id: 'user-b' }, path, 'PATCH')).status, 400)
    assert.equal((await call('token-a', { ...payload, category: 'unknown' }, path, 'PATCH')).status, 400)
    assert.equal((await call('token-b', payload, path, 'PATCH')).status, 404)
    assert.equal((await call('token-b', undefined, path, 'DELETE')).status, 404)
    const changed = await call('token-a', {
      ...payload, amountKrw: undefined, people: undefined, place: '수정된 장소', category: 'learning',
    }, path, 'PATCH')
    assert.equal(changed.status, 200)
    const { block } = await changed.json()
    assert.equal(block.id, blockId(1))
    assert.equal(block.place, '수정된 장소')
    assert.equal(block.category, 'learning')
    assert.equal(block.amountKrw, 0)
    assert.deepEqual(block.people, payload.people)
    assert.equal((await call('token-a', undefined, path, 'DELETE')).status, 204)
    assert.equal((await call('token-a', undefined, path, 'DELETE')).status, 404)
    assert.deepEqual(await (await call('token-a')).json(), { blocks: [] })
    assert.equal((await (await call('token-b')).json()).blocks.length, 1)
  })

  await t.test('같은 분에 끝난 Focus는 커밋 후 조회한 연결과 원본 일정 ID를 반환', async () => {
    const session = blockId(11)
    const response = await call('token-a', {...payload, endsAt: payload.startsAt,
      context: {type: null, details: {}, add: [], remove: [], create: [], creationKey: session,
        source: {session, focusedMs: 319}}})
    assert.equal(response.status, 201)
    const {block} = await response.json()
    assert.equal(block.startsAt, block.endsAt)
    assert.equal(block.sources[0].planId, blockId(12))
    assert.equal(block.sources[0].focusedMs, 319)
  })

  await t.test('삭제 확인은 원본을 숨기고 타인의 삭제·복구 요청을 거절한다', async () => {
    const path = '/'+blockId(10)+'/deletion'
    assert.equal((await call(null, {undo:false}, path)).status, 401)
    assert.equal((await call('token-a', {undo:'false'}, path)).status, 400)
    assert.equal((await call('token-b', {undo:false}, path)).status, 404)
    const deleted=await call('token-a',{undo:false},path)
    assert.equal(deleted.status,200)
    const receipt=await deleted.json()
    assert.ok(Number.isFinite(Date.parse(receipt.deadline)))
    assert.deepEqual(await (await call('token-a',{undo:false},path)).json(), receipt)
    assert.deepEqual(await (await call('token-a')).json(),{blocks:[]})
    assert.equal((await call('token-b', {undo:true}, path)).status, 404)
    assert.equal((await call('token-a', {undo:true}, path)).status, 200)
    assert.equal((await (await call('token-a')).json()).blocks[0].id,blockId(10))
    assert.equal((await call('token-a', {undo:true}, path)).status, 409)
  })

  await t.test('삭제 RPC가 없거나 반환값이 잘못되면 성공으로 응답하지 않는다', async () => {
    const path = '/'+blockId(10)+'/deletion'
    for(const issue of ['missing-deletion-rpc','bad-deletion-response']){
      fail=issue
      const response=await call('token-a',{undo:false},path)
      assert.equal(response.status,503)
      assert.doesNotMatch((await response.json()).error,/private storage detail/)
    }
    fail=undefined
  })

})
