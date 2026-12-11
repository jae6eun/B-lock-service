import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { authRedirect, clearAuthCallback, finishAuthCallback, readAuthCallback } from './authFlow'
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

  const [callback, setCallback] = useState(readAuthCallback)
  const callbackRequest = useRef<Promise<Session> | null>(null)
  const [callbackError, setCallbackError] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [recoveryUser, setRecoveryUser] = useState(() => sessionStorage.getItem('b-lock:password-recovery'))
  const [resetComplete, setResetComplete] = useState(false)

  useEffect(() => {
    if (callback) clearAuthCallback()
  }, [callback])

  async function verifyLink() {
    if (!callback || callbackRequest.current) return
    callbackRequest.current = finishAuthCallback(callback)
    try {
      const verified = await callbackRequest.current
      if (callback.flow === 'recovery') {
        sessionStorage.setItem('b-lock:password-recovery', verified.user.id)
        setRecoveryUser(verified.user.id)
      }
      setConfirmed(callback.flow === 'signup')
      setCallback(null)
    } catch {
      setCallbackError(true)
    } finally {
      callbackRequest.current = null
    }
  }

  function leaveRecovery() {
    sessionStorage.removeItem('b-lock:password-recovery')
    setRecoveryUser(null)
  }

  if (!supabase) return <p>로그인 설정을 확인하세요. 환경변수 입력 후 프론트 개발 서버를 재시작하세요.</p>
  if (callback) return <AuthLink key={callback.flow} flow={callback.flow} invalid={callback.failed || callbackError}
    onVerify={verifyLink} onClose={() => {setCallback(null);setCallbackError(false)}} />
  if (session === undefined) return <p role="status">로그인 상태 확인 중…</p>
  if (session && recoveryUser === session.user.id) return <AuthForm mode="update" onReset={() => {leaveRecovery();setResetComplete(true)}} />
  if (!session) return <AuthForm />
  if (confirmed || resetComplete) return <AuthPanel title="인증 완료">
    <PixelNotice kind="success">{resetComplete ? '비밀번호를 변경했어요.' : '이메일을 확인했어요. 로그인되었어요.'}</PixelNotice>
    <PixelButton variant="primary" onClick={() => {setConfirmed(false);setResetComplete(false)}}>B-LOCK 시작</PixelButton>
  </AuthPanel>
  return <Account key={session.user.id}>{(query,todayRequest) => children(session.access_token, query, session.user.id,startToday,todayRequest)}</Account>
}

function AuthPanel({title, children}: {title: string; children: ReactNode}) {
  return <div className="login-screen" data-pixel-controls>
    <section className="login-panel" aria-labelledby="login-title">
      <header className="login-title-bar"><h1 id="login-title">{title}</h1></header>
      <div className="login-form">
        <div className="login-intro">
          <p className="login-brand">B-LOCK</p>
          <p>Block으로 기록하고, Blog로 읽고, 기억을 Lock하다.</p>
        </div>
        {children}
      </div>
    </section>
  </div>
}

function AuthLink({flow, invalid, onVerify, onClose}: {
  flow: 'signup' | 'recovery' | 'google'; invalid: boolean; onVerify: () => Promise<void>; onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  const title = {signup:'이메일 확인', recovery:'비밀번호 재설정', google:'Google 로그인'}[flow]
  return <AuthPanel title={title}>
    {invalid ? <>
      <PixelNotice kind="error">인증 링크를 사용할 수 없어요. 만료되었거나 이미 사용된 링크일 수 있어요. 로그인 화면에서 다시 요청해 주세요.</PixelNotice>
      <PixelButton onClick={onClose}>돌아가기</PixelButton>
    </> : <PixelButton variant="primary" disabled={busy} onClick={async () => {
      setBusy(true)
      try { await onVerify() } finally { setBusy(false) }
    }}>{busy ? '확인 중…' : flow === 'google' ? 'Google 로그인 완료' : '인증 링크 확인'}</PixelButton>}
  </AuthPanel>
}

type FormMode = 'login' | 'signup' | 'request' | 'update'

function AuthForm({mode: initialMode = 'login', onReset}: {mode?: FormMode; onReset?: () => void}) {
  const [mode, setMode] = useState(initialMode)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const title = {login:'로그인', signup:'회원가입', request:'비밀번호 재설정', update:'새 비밀번호 설정'}[mode]

  function changeMode(next: FormMode) {
    setMode(next);setError('');setNotice('')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || busy) return
    const fields = new FormData(event.currentTarget)
    const email = String(fields.get('email') ?? '').trim()
    const password = String(fields.get('password') ?? '')
    if ((mode === 'signup' || mode === 'update') && password !== fields.get('confirmation')) {
      setError('비밀번호 확인이 일치하지 않아요.')
      return
    }
    setBusy(true);setError('');setNotice('')
    try {
      const result = mode === 'login' ? await supabase.auth.signInWithPassword({email,password})
        : mode === 'signup' ? await supabase.auth.signUp({email,password,options:{emailRedirectTo:authRedirect('signup')}})
        : mode === 'request' ? await supabase.auth.resetPasswordForEmail(email,{redirectTo:authRedirect('recovery')})
        : await supabase.auth.updateUser({password})
      if (result.error) {
        if (result.error.status === 429) setError('요청이 많아요. 잠시 후 다시 시도해 주세요.')
        else if (result.error.code === 'email_not_confirmed') setError('받은 편지함에서 이메일 확인을 완료해 주세요.')
        else setError(mode === 'login' ? '로그인하지 못했습니다. 계정 정보와 연결 상태를 확인하세요.'
          : '요청을 완료하지 못했어요. 입력 정보와 연결 상태를 확인해 주세요.')
        return
      }
      if (mode === 'signup') setNotice('확인 메일이 발송되면 링크를 열어 가입을 완료해 주세요.')
      if (mode === 'request') setNotice('등록된 이메일이라면 비밀번호 재설정 링크가 도착해요.')
      if (mode === 'update') onReset?.()
    } catch {
      setError('인증 서버에 연결할 수 없습니다.')
    } finally {
      setBusy(false)
    }
  }

  async function signInWithGoogle() {
    if (!supabase || busy) return
    setBusy(true);setError('')
    try {
      const {error} = await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:authRedirect('google')}})
      if (error) throw error
    } catch {
      setError('Google 로그인에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.')
      setBusy(false)
    }
  }

  return <AuthPanel title={title}>
    <form key={mode} className="auth-fields" onSubmit={submit}>
      {mode !== 'update' && <PixelInput label="이메일" type="email" name="email" autoComplete="username" required disabled={busy} />}
      {mode !== 'request' && <PixelInput label="비밀번호" type="password" name="password" autoComplete={mode==='login'?'current-password':'new-password'}
        minLength={mode==='login'?undefined:8} required disabled={busy} />}
      {(mode === 'signup' || mode === 'update') && <PixelInput label="비밀번호 확인" type="password" name="confirmation" autoComplete="new-password"
        minLength={8} required disabled={busy} />}
      <PixelButton type="submit" variant="primary" disabled={busy}>{busy ? '처리 중…' : {login:'로그인',signup:'회원가입',request:'재설정 메일 보내기',update:'비밀번호 변경'}[mode]}</PixelButton>
    </form>
    {error && <PixelNotice kind="error">{error}</PixelNotice>}
    {notice && <PixelNotice kind="success">{notice}</PixelNotice>}
    {mode === 'login' ? <>
      <PixelButton disabled={busy} onClick={() => void signInWithGoogle()}>Google로 계속하기</PixelButton>
      <div className="auth-links">
        <PixelButton variant="text" disabled={busy} onClick={() => changeMode('signup')}>회원가입</PixelButton>
        <PixelButton variant="text" disabled={busy} onClick={() => changeMode('request')}>비밀번호 재설정</PixelButton>
      </div>
    </> : mode !== 'update' && <PixelButton variant="text" disabled={busy} onClick={() => changeMode('login')}>로그인으로 돌아가기</PixelButton>}
  </AuthPanel>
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
