import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../api/client'
import { environmentApi } from '../api/environment.api'
import type { EnvironmentStatus } from '../types/environment'

const POLL_MS = 2000

const errorMessage = (err: unknown) =>
  err instanceof ApiError ? err.message : 'Could not reach the server.'

/**
 * Starea mediului de lucru al proiectului. Cât timp pornește, o verificăm la
 * câteva secunde, ca pagina să afle când e gata.
 */
export function useEnvironment(projectId: string) {
  const [status, setStatus] = useState<EnvironmentStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    let active = true
    environmentApi.get(projectId).then(
      (res) => {
        if (!active) return
        setStatus(res.status)
        setError(null)
      },
      (err: unknown) => {
        if (active) setError(errorMessage(err))
      },
    )
    return () => {
      active = false
    }
  }, [projectId, refreshKey])

  useEffect(() => {
    if (status !== 'starting') return
    const timer = setTimeout(() => setRefreshKey((key) => key + 1), POLL_MS)
    return () => clearTimeout(timer)
  }, [status, refreshKey])

  const refresh = useCallback(() => setRefreshKey((key) => key + 1), [])

  // Aruncă eroarea mai departe, ca butonul care a pornit acțiunea s-o arate.
  const start = useCallback(async () => {
    const res = await environmentApi.start(projectId)
    setStatus(res.status)
    setError(null)
  }, [projectId])

  const stop = useCallback(async () => {
    const res = await environmentApi.stop(projectId)
    setStatus(res.status)
    setError(null)
  }, [projectId])

  const remove = useCallback(async () => {
    await environmentApi.remove(projectId)
    setStatus('deleted')
    setError(null)
  }, [projectId])

  return { status, error, refresh, start, stop, remove }
}
