import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ApiError } from '../api/client'
import { filesApi } from '../api/files.api'
import { isSameOrInside } from '../types/file'

// Un fișier deschis în editor (US07), cu textul salvat și cel din editor.
export interface OpenFile {
  path: string
  name: string
  status: 'loading' | 'ready' | 'error'
  // Ce e pe server; `content` diferit înseamnă modificări nesalvate.
  saved: string
  content: string
  error: string | null
  saving: boolean
  saveError: string | null
}

const errorMessage = (err: unknown) =>
  err instanceof ApiError ? err.message : 'Nu s-a putut contacta serverul.'

export const isDirty = (file: OpenFile) => file.status === 'ready' && file.content !== file.saved

export function useOpenFiles(projectId: string) {
  const [files, setFiles] = useState<OpenFile[]>([])
  const [activePath, setActivePath] = useState<string | null>(null)
  // Fișierele așa cum sunt acum, pentru salvări pornite din callback-uri vechi.
  const filesRef = useRef(files)
  useLayoutEffect(() => {
    filesRef.current = files
  }, [files])

  const update = useCallback((path: string, change: Partial<OpenFile>) => {
    setFiles((prev) => prev.map((file) => (file.path === path ? { ...file, ...change } : file)))
  }, [])

  const load = useCallback(
    (path: string) => {
      update(path, { status: 'loading', error: null })
      filesApi.read(projectId, path).then(
        ({ content }) => update(path, { status: 'ready', saved: content, content, error: null }),
        (err: unknown) => update(path, { status: 'error', error: errorMessage(err) }),
      )
    },
    [projectId, update],
  )

  const open = useCallback(
    (path: string, name: string) => {
      setActivePath(path)
      if (filesRef.current.some((file) => file.path === path)) return
      setFiles((prev) => [
        ...prev,
        { path, name, status: 'loading', saved: '', content: '', error: null, saving: false, saveError: null },
      ])
      load(path)
    },
    [load],
  )

  // Fila activă devine vecina din dreapta (sau din stânga, dacă era ultima).
  const close = useCallback((paths: (path: string) => boolean) => {
    const current = filesRef.current
    const remaining = current.filter((file) => !paths(file.path))
    setFiles(remaining)
    setActivePath((active) => {
      if (active === null || remaining.some((file) => file.path === active)) return active
      const index = current.findIndex((file) => file.path === active)
      const after = current.slice(index + 1).find((file) => !paths(file.path))
      const before = current.slice(0, index).reverse().find((file) => !paths(file.path))
      return (after ?? before)?.path ?? null
    })
  }, [])

  const closeFile = useCallback((path: string) => close((p) => p === path), [close])

  // Un fișier sau un director șters din arbore: tot ce era în el se închide.
  const closeDeleted = useCallback(
    (deletedPath: string) => close((p) => isSameOrInside(p, deletedPath)),
    [close],
  )

  const edit = useCallback((path: string, content: string) => update(path, { content, saveError: null }), [update])

  const save = useCallback(
    async (path: string) => {
      const file = filesRef.current.find((f) => f.path === path)
      if (!file || file.status !== 'ready' || file.saving || !isDirty(file)) return
      const content = file.content
      update(path, { saving: true, saveError: null })
      try {
        await filesApi.save(projectId, path, content)
        // Ce s-a scris între timp rămâne nesalvat.
        update(path, { saving: false, saved: content })
      } catch (err) {
        update(path, { saving: false, saveError: errorMessage(err) })
      }
    },
    [projectId, update],
  )

  const dirtyPaths = useMemo(() => new Set(files.filter(isDirty).map((file) => file.path)), [files])

  // Browserul întreabă înainte să plece de pe pagină cu modificări nesalvate.
  useEffect(() => {
    if (dirtyPaths.size === 0) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirtyPaths])

  const active = files.find((file) => file.path === activePath) ?? null

  return { files, active, activePath, setActivePath, open, closeFile, closeDeleted, edit, save, reload: load, dirtyPaths }
}
