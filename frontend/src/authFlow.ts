import { supabase } from './supabase'

export type AuthFlow = 'signup' | 'recovery' | 'google'

export function authRedirect(flow: AuthFlow) {
  const url = new URL('/', window.location.origin)
  url.searchParams.set('auth', flow)
  return url.toString()
}

export function readAuthCallback() {
  const url = new URL(window.location.href)
  const flow = url.searchParams.get('auth')
  if (flow !== 'signup' && flow !== 'recovery' && flow !== 'google') return null
  const fragment = new URLSearchParams(url.hash.slice(1))
  return {
    flow,
    code: url.searchParams.get('code'),
    token: fragment.get('token_hash') ?? url.searchParams.get('token_hash'),
    failed: ['error', 'error_code'].some(key => url.searchParams.has(key) || fragment.has(key)),
  } as const
}

export function clearAuthCallback() {
  const url = new URL(window.location.href)
  for (const key of ['auth', 'code', 'token_hash', 'error', 'error_code', 'error_description']) url.searchParams.delete(key)
  url.hash = ''
  window.history.replaceState(window.history.state, '', url)
}

export async function finishAuthCallback(callback: NonNullable<ReturnType<typeof readAuthCallback>>) {
  if (!supabase || callback.failed) throw new Error()
  const result = callback.flow === 'google' && callback.code
    ? await supabase.auth.exchangeCodeForSession(callback.code)
    : callback.flow !== 'google' && callback.token
      ? await supabase.auth.verifyOtp({ token_hash: callback.token, type: callback.flow === 'signup' ? 'email' : 'recovery' })
      : null
  if (!result?.data.session || result.error) throw new Error()
  return result.data.session
}
