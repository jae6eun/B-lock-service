import { useState } from 'react'

export default function ServerHealthCheck() {
  const [checking, setChecking] = useState(false)
  const [result, setResult] = useState('')

  async function checkServer() {
    setChecking(true)
    setResult('연결 확인 중…')
    try {
      const response = await fetch('/api/health', { cache: 'no-store' })
      if (!response.ok) {
        setResult(`연결 확인 실패 (HTTP ${response.status}). 서버 실행 후 다시 확인하세요.`)
        return
      }
      const data = await response.json()
      setResult(data?.status === 'ok'
        ? JSON.stringify(data)
        : '서버 상태 응답 형식을 확인하세요.')
    } catch {
      setResult('응답을 읽지 못했습니다. 서버 실행 후 다시 확인하세요.')
    } finally {
      setChecking(false)
    }
  }

  return (
    <footer className="workspace__health">
      <button type="button" disabled={checking} onClick={checkServer}>개발 서버 연결 확인</button>
      <output aria-live="polite">{result}</output>
    </footer>
  )
}
