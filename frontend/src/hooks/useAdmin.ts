import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { adminApi } from '../api/admin.api'
import { ApiError } from '../api/client'
import type { AdminSession, AdminUser, AdminUserPage, AdminWorkspace } from '../types/admin'

export type LoadStatus = 'loading' | 'ready' | 'error'

export interface Loaded<T> {
  data: T | null
  status: LoadStatus
  error: string | null
  /** The HTTP status of the error, e.g. 404; null if the server wasn't reached. */
  errorStatus: number | null
  reload: () => void
  setData: Dispatch<SetStateAction<T | null>>
}

interface Settled {
  // The request it answers; while it isn't the current one, we're loading.
  request: string
  error: { message: string; status: number | null } | null
}

// Calls `load` again whenever `key` changes, or on reload(); answers for an
// older request are dropped. The last data stays while the next loads, so a
// list doesn't flash empty while someone types a search.
function useLoad<T>(load: () => Promise<T>, key: string): Loaded<T> {
  const [data, setData] = useState<T | null>(null)
  const [reloads, setReloads] = useState(0)
  const [settled, setSettled] = useState<Settled | null>(null)
  const request = JSON.stringify([key, reloads])
  const loadRef = useRef(load)
  useEffect(() => {
    loadRef.current = load
  })

  useEffect(() => {
    let active = true
    loadRef.current().then(
      (result) => {
        if (!active) return
        setData(result)
        setSettled({ request, error: null })
      },
      (err: unknown) => {
        if (!active) return
        setSettled({
          request,
          error:
            err instanceof ApiError
              ? { message: err.message, status: err.status }
              : { message: 'Could not reach the server.', status: null },
        })
      },
    )
    return () => {
      active = false
    }
  }, [request])

  const reload = useCallback(() => setReloads((n) => n + 1), [])
  const error = settled?.request === request ? settled.error : null
  const status: LoadStatus = settled?.request !== request ? 'loading' : error ? 'error' : 'ready'

  return { data, status, error: error?.message ?? null, errorStatus: error?.status ?? null, reload, setData }
}

export function useAdminUsers(search: string, page: number): Loaded<AdminUserPage> {
  return useLoad(() => adminApi.listUsers(search, page), JSON.stringify([search, page]))
}

export function useAdminUser(userId: string): Loaded<AdminUser> {
  return useLoad(() => adminApi.getUser(userId).then((res) => res.user), userId)
}

export function useAdminSessions(userId: string): Loaded<AdminSession[]> {
  return useLoad(() => adminApi.listSessions(userId).then((res) => res.sessions), userId)
}

export function useAdminWorkspaces(userId: string, search: string): Loaded<AdminWorkspace[]> {
  return useLoad(
    () => adminApi.listWorkspaces(userId, search).then((res) => res.workspaces),
    JSON.stringify([userId, search]),
  )
}
