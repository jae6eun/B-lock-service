import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'

export default function AuthGate({ children }: { children: (token: string, query: { value: string; revision: number } | null, userId:string,focusSlot:HTMLDivElement|null) => ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined)

  useEffect(() => {
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((_event, current) => setSession(current))
    return () => data.subscription.unsubscribe()
  }, [])

  if (!supabase) return <p>로그인 설정을 확인하세요. 환경변수 입력 후 프론트 개발 서버를 재시작하세요.</p>
  if (session === undefined) return <p role="status">로그인 상태 확인 중…</p>
  if (!session) return <LoginForm />
  // 계정 전환 시 폼과 Timeline의 조회 상태를 초기화한다.
  return <Account key={session.user.id}>{(query,slot) => children(session.access_token, query, session.user.id,slot)}</Account>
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
    <form className="login-form" onSubmit={login}>
      <h1>B-LOCK</h1>
      <h2>로그인</h2>
      <label>이메일<input type="email" name="email" autoComplete="username" required /></label>
      <label>비밀번호<input type="password" name="password" autoComplete="current-password" required /></label>
      <button type="submit" disabled={busy}>{busy ? '로그인 중…' : '로그인'}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

function Account({ children }: { children: (query: { value: string; revision: number } | null,slot:HTMLDivElement|null) => ReactNode }) {
  const [query, setQuery] = useState<{ value: string; revision: number } | null>(null)
  const [slot,setSlot]=useState<HTMLDivElement|null>(null)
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
        <span className="service-brand">B-LOCK</span>
        <div className="focus-slot" ref={setSlot}/>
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
      {children(query,slot)}
    </>
  )
}
