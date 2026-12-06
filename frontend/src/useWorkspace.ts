import { useEffect, useRef, useState } from 'react'
import { listRows, requestRows } from './workspaceApi'
import type { Archive, Link, Note, Plan, Resource } from './workspaceApi'

export type Change = (resource: Resource, method: 'POST' | 'PATCH' | 'DELETE', body?: object, id?: string) => Promise<boolean>

export function useWorkspaceRows(token: string, resource: Resource, externalRevision=0,readingShelf=false) {
  const [rows, setRows] = useState<(Plan | Archive | Link | Note)[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    void listRows<Plan | Archive | Link | Note>(token, resource, controller.signal,readingShelf).then(data => {
      if (!controller.signal.aborted) setRows(data)
    }).catch((error: Error) => {
      if (!controller.signal.aborted) setError(error.message)
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [token, resource, revision, externalRevision,readingShelf])

  function reload() {
    setError('')
    setLoading(true)
    setRevision(current => current + 1)
  }
  return { rows, error, loading, reload }
}

export function useWorkspaceChange(token: string, reload: (resource: Resource) => void) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])
  const change: Change = async (resource, method, body, id) => {
    if (pending.current) return false
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError('')
    try {
      await requestRows(token, resource, AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]), method, body, id)
      if (controller.signal.aborted) return false
      reload(resource)
      return true
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : '변경 결과를 확인하지 못했어요.')
      return false
    } finally {
      pending.current = null
      setBusy(false)
    }
  }
  return { change, busy, error }
}

