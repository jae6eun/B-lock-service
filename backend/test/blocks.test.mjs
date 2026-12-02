import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { app } from '../src/app.ts'

test('Block API와 합성 Supabase 계약', async t => {
  const users = { 'Bearer token-a': 'user-a', 'Bearer token-b': 'user-b' }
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
      const row = { ...payload, id: `block-${rows.length + 1}`, user_id: userId,
        amount_krw: payload.amount_krw === null ? null : String(payload.amount_krw) }
      rows.push(row)
      return reply(201, [row])
    }
    assert.equal(url.searchParams.get('user_id'), `eq.${userId}`)
    assert.equal(url.searchParams.get('order'), 'starts_at.asc,id.asc')
    const offset = Number(url.searchParams.get('offset'))
    const limit = Number(url.searchParams.get('limit'))
    reply(200, rows.filter(row => row.user_id === userId).slice(offset, offset + limit))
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
  const call = (token, body, query = '') => fetch(base + query, {
    method: body === undefined ? 'GET' : 'POST',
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
      ...payload, id: 'block-1', activityName: null, memo: null,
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
})
