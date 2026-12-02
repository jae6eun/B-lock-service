import { useEffect, useRef, useState } from 'react'
import './App.css'
import type { Block, BlockInput } from './block'
import Timeline from './Timeline'
import BlockCreateForm from './BlockCreateForm'
import ServerHealthCheck from './ServerHealthCheck'
import AuthGate from './AuthGate'
import { loadBlocks, saveBlock } from './blockApi'

export default function App() {
  return (
    <main className="workspace">
      <header className="workspace__header">
        <h1><span className="workspace__mark" aria-hidden="true" />B-LOCK</h1>
        <span>한국 시간 · 분 단위</span>
      </header>
      <AuthGate>{token => <BlockWorkspace token={token} />}</AuthGate>
      {import.meta.env.DEV && <ServerHealthCheck />}
    </main>
  )
}

function BlockWorkspace({ token }: { token: string }) {
  const [blocks, setBlocks] = useState<Block[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [revision, setRevision] = useState(0)
  const pendingLoad = useRef<AbortController | null>(null)
  const pendingSave = useRef<AbortController | null>(null)

  useEffect(() => () => pendingSave.current?.abort(), [])

  useEffect(() => {
    const controller = new AbortController()
    pendingLoad.current = controller
    async function refresh() {
      try {
        const list = await loadBlocks(token, controller.signal)
        if (!controller.signal.aborted) {
          setBlocks(list)
          setLoadError('')
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setLoadError(error instanceof Error ? error.message : 'Timeline을 불러올 수 없습니다.')
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void refresh()
    return () => controller.abort()
  }, [token, revision])

  function reload() {
    pendingLoad.current?.abort()
    setLoading(true)
    setLoadError('')
    setRevision(current => current + 1)
  }

  async function addBlock(input: BlockInput) {
    const controller = new AbortController()
    pendingSave.current = controller
    try {
      const saved = await saveBlock(input, token, controller.signal)
      if (controller.signal.aborted) return
      setBlocks(current => [...current.filter(block => block.id !== saved.id), saved])
      reload()
    } catch (error) {
      if (!controller.signal.aborted) reload()
      throw error
    } finally {
      pendingSave.current = null
    }
  }

  return (
    <div className="workspace__panels">
      <BlockCreateForm onAddBlock={addBlock} />
      <Timeline blocks={blocks} loading={loading} error={loadError} onRetry={reload} />
    </div>
  )
}
