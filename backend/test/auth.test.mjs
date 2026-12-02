import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { app } from '../src/app.ts'

// 외부 계정·환경 파일 없이 Express와 합성 Auth 서버 사이의 계약을 검증한다.
test('보호된 사용자 조회', async (t) => {
  const fixtureKey = 'sb_publishable_fixture'
  const auth = createServer((request, response) => {
    assert.equal(request.url, '/auth/v1/user')
    assert.equal(request.headers.apikey, fixtureKey)
    const header = request.headers.authorization
    if (header === 'Bearer unavailable') {
      response.writeHead(503).end()
    } else if (header === 'Bearer fixture-a' || header === 'Bearer fixture-b') {
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ id: header === 'Bearer fixture-a' ? 'user-a' : 'user-b' }))
    } else {
      response.writeHead(401).end()
    }
  })
  auth.listen(0, '127.0.0.1')
  await once(auth, 'listening')
  t.after(() => auth.close())
  process.env.SUPABASE_URL = `http://127.0.0.1:${auth.address().port}`
  process.env.SUPABASE_PUBLISHABLE_KEY = fixtureKey

  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const base = `http://127.0.0.1:${server.address().port}`
  const me = (authorization) => fetch(`${base}/api/auth/me?userId=ignored`, {
    headers: authorization ? { Authorization: authorization } : {},
  })

  await t.test('공개 health, 인증 헤더 누락·형식 오류·거부된 토큰', async () => {
    assert.deepEqual(await (await fetch(`${base}/api/health`)).json(), { status: 'ok' })
    for (const header of [undefined, 'Basic fixture', 'Bearer rejected']) {
      assert.equal((await me(header)).status, 401)
    }
  })
  await t.test('사용자 A/B는 각각 Auth가 확인한 본인 ID만 받음', async () => {
    for (const suffix of ['a', 'b']) {
      const response = await me(`Bearer fixture-${suffix}`)
      assert.equal(response.status, 200)
      assert.equal(response.headers.get('cache-control'), 'no-store')
      assert.deepEqual(await response.json(), { userId: `user-${suffix}` })
    }
  })
  await t.test('인증 서비스 장애 또는 설정 누락 시 보호된 응답 차단', async () => {
    assert.equal((await me('Bearer unavailable')).status, 503)
    delete process.env.SUPABASE_PUBLISHABLE_KEY
    assert.equal((await me('Bearer fixture-a')).status, 503)
  })
})
