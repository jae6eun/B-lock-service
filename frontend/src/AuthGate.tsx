import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { PixelButton, PixelInput, PixelNotice } from './PixelControls'

export default function AuthGate({ children }: { children: (token: string, query: { value: string; revision: number } | null, userId:string,startToday:boolean, todayRequest:number) => ReactNode }) {
  const [{session,startToday},setAuth] = useState<{session:Session|null|undefined;startToday:boolean}>({
    session:undefined,startToday:false,
  })

  useEffect(() => {
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((_event, current) => setAuth(previous => ({
      session:current,
      startToday:!!current && (previous.session===null || previous.startToday),
    })))
    return () => data.subscription.unsubscribe()
  }, [])

  if (!supabase) return <p>로그인 설정을 확인하세요. 환경변수 입력 후 프론트 개발 서버를 재시작하세요.</p>
  if (session === undefined) return <p role="status">로그인 상태 확인 중…</p>
  if (!session) return <LoginForm />
  // 계정 전환 시 폼과 Timeline의 조회 상태를 초기화한다.
  return <Account key={session.user.id}>{(query,todayRequest) => children(session.access_token, query, session.user.id,startToday,todayRequest)}</Account>
}

function LoginForm() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || busy) return
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      const result = await supabase.auth.signInWithPassword({
        email: String(fields.get('email')).trim(),
        password: String(fields.get('password')),
      })
      if (result.error) setError('로그인하지 못했습니다. 계정 정보와 연결 상태를 확인하세요.')
    } catch {
      setError('로그인 서버에 연결할 수 없습니다.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-screen" data-pixel-controls>
      <section className="login-panel" aria-labelledby="login-title">
        <header className="login-title-bar">
          <h1 id="login-title">로그인</h1>
        </header>
        <form className="login-form" onSubmit={login}>
          <div className="login-intro">
            <p className="login-brand">B-LOCK</p>
            <p>Block으로 기록하고, Blog로 읽고, 기억을 Lock하다.</p>
          </div>
          <PixelInput label="이메일" type="email" name="email" autoComplete="username" required />
          <PixelInput label="비밀번호" type="password" name="password" autoComplete="current-password" required />
          <PixelButton type="submit" variant="primary" disabled={busy}>{busy ? '로그인 중…' : '로그인'}</PixelButton>
          {error && <PixelNotice kind="error">{error}</PixelNotice>}
        </form>
      </section>
    </div>
  )
}

function Account({ children }: { children: (query: { value: string; revision: number } | null,todayRequest:number) => ReactNode }) {
  const [query, setQuery] = useState<{ value: string; revision: number } | null>(null)
  const [todayRequest,setTodayRequest]=useState(0)
  const [logoutError, setLogoutError] = useState('')
  const [signingOut, setSigningOut] = useState(false)

  async function logout() {
    if (!supabase) return
    setSigningOut(true)
    setLogoutError('')
    try {
      const result = await supabase.auth.signOut({ scope: 'local' })
      if (result.error) throw result.error
    } catch {
      setLogoutError('로그아웃을 완료하지 못했습니다. 다시 시도하세요.')
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <>
      <header className="service-bar">
        <button type="button" className="service-brand service-brand-link" aria-label="B-LOCK · 오늘의 Timeline & Blog"
          onClick={()=>{setQuery(null);setTodayRequest(n=>n+1)}}>B-LOCK</button>
        <details className="account-menu">
          <summary>계정</summary>
          <div>
            <button type="button" onClick={logout} disabled={signingOut}>로그아웃</button>
            {logoutError && <p role="alert">{logoutError}</p>}
          </div>
        </details>
        <form role="search" className="service-search" data-pixel-controls onSubmit={event => {
          event.preventDefault()
          const value = String(new FormData(event.currentTarget).get('query') ?? '')
          setQuery(previous => ({ value, revision: (previous?.revision ?? 0) + 1 }))
        }}>
          <input name="query" type="search" className="px-native-field" aria-label="검색" placeholder="Block 검색" />
          <button type="submit">검색</button>
        </form>
      </header>
      {children(query,todayRequest)}
    </>
  )
}
