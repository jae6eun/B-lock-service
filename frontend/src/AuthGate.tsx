import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'

export default function AuthGate({ children }: { children: (token: string) => ReactNode }) {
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
  return <Account key={session.user.id} session={session}>{children(session.access_token)}</Account>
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
      <h2>로그인</h2>
      <label>이메일<input type="email" name="email" autoComplete="username" required /></label>
      <label>비밀번호<input type="password" name="password" autoComplete="current-password" required /></label>
      <button type="submit" disabled={busy}>{busy ? '로그인 중…' : '로그인'}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

function Account({ session, children }: { session: Session; children: ReactNode }) {
  const [message, setMessage] = useState('서버에서 사용자 확인 중…')
  const [attempt, setAttempt] = useState(0)
  const [logoutError, setLogoutError] = useState('')
  const [signingOut, setSigningOut] = useState(false)
  const { access_token: token, user: { id } } = session

  useEffect(() => {
    const controller = new AbortController()
    async function verify() {
      let result: string
      try {
        const response = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
          cache: 'no-store',
        })
        if (response.ok) {
          const data = await response.json()
          result = data?.userId === id
            ? `서버 확인 사용자 ID · ${id}`
            : '로그인 사용자와 서버 응답이 다릅니다.'
        } else {
          result = response.status === 401 ? '다시 로그인하세요.' : '서버 설정과 연결을 확인하세요.'
        }
      } catch {
        result = '서버 사용자 확인에 실패했습니다.'
      }
      if (!controller.signal.aborted) setMessage(result)
    }
    void verify()
    return () => controller.abort()
  }, [token, id, attempt])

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
      <section className="account-panel" aria-label="로그인 계정">
        <p role="status">{message}</p>
        <button onClick={() => { setMessage('서버에서 사용자 확인 중…'); setAttempt(n => n + 1) }}>서버 사용자 다시 확인</button>
        <button onClick={logout} disabled={signingOut}>로그아웃</button>
        {logoutError && <p role="alert">{logoutError}</p>}
      </section>
      {children}
    </>
  )
}
