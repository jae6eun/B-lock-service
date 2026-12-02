import type { RequestHandler } from 'express'

// 신원은 서버 설정에 지정된 프로젝트의 Auth 응답에서만 가져온다.
export const requireUser: RequestHandler = async (request, response, next) => {
  response.set('Cache-Control', 'no-store')
  const token = /^Bearer ([^\s,]+)$/i.exec(request.get('Authorization') ?? '')?.[1]
  if (!token) {
    response.status(401).json({ error: '로그인이 필요합니다.' })
    return
  }

  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_PUBLISHABLE_KEY
  if (!url || !key?.startsWith('sb_publishable_')) {
    response.status(503).json({ error: '서버 인증 설정을 확인하세요.' })
    return
  }

  try {
    const endpoint = new URL('/auth/v1/user', url)
    if (endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && endpoint.hostname === '127.0.0.1')) {
      throw new Error('인증 서버 주소 오류')
    }
    const headers = { apikey: key, Authorization: `Bearer ${token}` }
    const result = await fetch(endpoint, {
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    })
    if ([400, 401, 403].includes(result.status)) {
      response.status(401).json({ error: '인증이 만료되었거나 유효하지 않습니다.' })
      return
    }
    if (!result.ok) throw new Error('인증 서버 응답 오류')
    const user = await result.json()
    if (typeof user?.id !== 'string' || !user.id.trim()) throw new Error('사용자 확인 실패')
    response.locals.userId = user.id
    response.locals.supabaseEndpoint = endpoint
    response.locals.supabaseHeaders = headers
  } catch {
    response.status(503).json({ error: '인증 서버 연결을 확인하고 다시 시도하세요.' })
    return
  }
  next()
}
