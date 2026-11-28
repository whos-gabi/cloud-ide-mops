import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ApiError } from '../api/client'
import { filesApi } from '../api/files.api'
import { isSameOrInside } from '../types/file'

// Un fișier deschis în editor (US07), cu textul salvat și cel din editor.
export interface OpenFile {
  // Unic pentru fiecare deschidere: un răspuns sosit pentru o filă închisă și
  // redeschisă între timp nu mai e aplicat.
  id: number
  path: string
  name: string
  status: 'loading' | 'ready' | 'error'
  // Ce e pe server; `content` diferit înseamnă modificări nesalvate.
  saved: string
  content: string
  error: string | null
  saving: boolean
  saveError: string | null
  // Modificările nesalvate au fost recuperate din acest tab (ex. după o reautentificare).
  restored: boolean
}

const errorMessage = (err: unknown) =>
  err instanceof ApiError ? err.message : 'Nu s-a putut contacta serverul.'

export const isDirty = (file: OpenFile) => file.status === 'ready' && file.content !== file.saved

// Modificările nesalvate se țin și în sessionStorage (doar în acest tab), ca să
// nu se piardă dacă sesiunea expiră sau pagina se reîncarcă. Stocarea poate
// lipsi (mod privat, cotă plină): atunci editorul merge la fel, doar fără copie.
const draftKey = (projectId: string, path: string) => `cloud-ide:draft:${projectId}:${path}`
const draftPrefix = (projectId: string) => `cloud-ide:draft:${projectId}:`

function readDraft(projectId: string, path: string): string | null {
  try {
    return sessionStorage.getItem(draftKey(projectId, path))
  } catch {
    return null
  }
}

function writeDraft(projectId: string, path: string, content: string) {
  try {
    sessionStorage.setItem(draftKey(projectId, path), content)
  } catch {
    // Fără copie de rezervă; modificarea rămâne în editor.
  }
}

function removeDrafts(projectId: string, matches: (path: string) => boolean) {
  try {
    const prefix = draftPrefix(projectId)
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const key = sessionStorage.key(i)
      if (key?.startsWith(prefix) && matches(key.slice(prefix.length))) sessionStorage.removeItem(key)
    }
  } catch {
    // Nimic de șters.
  }
}

export function useOpenFiles(projectId: string) {
  const [files, setFiles] = useState<OpenFile[]>([])
  const [activePath, setActivePath] = useState<string | null>(null)
  const nextId = useRef(1)
  // Fișierele așa cum sunt acum, pentru salvări pornite din callback-uri vechi.
  const filesRef = useRef(files)
  useLayoutEffect(() => {
    filesRef.current = files
  }, [files])

  // Schimbă doar fila cu acest id, dacă mai e deschisă.
  const update = useCallback((id: number, change: Partial<OpenFile>) => {
    setFiles((prev) => prev.map((file) => (file.id === id ? { ...file, ...change } : file)))
  }, [])

  const load = useCallback(
    (id: number, path: string) => {
      update(id, { status: 'loading', error: null })
      filesApi.read(projectId, path).then(
        ({ content }) => {
          const draft = readDraft(projectId, path)
          if (draft !== null && draft === content) removeDrafts(projectId, (p) => p === path)
          const restored = draft !== null && draft !== content
          update(id, { status: 'ready', saved: content, content: restored ? draft : content, error: null, restored })
        },
        (err: unknown) => update(id, { status: 'error', error: errorMessage(err) }),
      )
    },
    [projectId, update],
  )

  const open = useCallback(
    (path: string, name: string) => {
      setActivePath(path)
      if (filesRef.current.some((file) => file.path === path)) return
      const id = nextId.current++
      const entry: OpenFile = {
        id,
        path,
        name,
        status: 'loading',
        saved: '',
        content: '',
        error: null,
        saving: false,
        saveError: null,
        restored: false,
      }
      setFiles((prev) => (prev.some((file) => file.path === path) ? prev : [...prev, entry]))
      load(id, path)
    },
    [load],
  )

  const retry = useCallback(
    (path: string) => {
      const file = filesRef.current.find((f) => f.path === path)
      if (file) load(file.id, path)
    },
    [load],
  )

  // Fila activă devine vecina din dreapta (sau din stânga, dacă era ultima).
  // Modificările nesalvate ale filelor închise se pierd, deci și copiile lor.
  const close = useCallback(
    (paths: (path: string) => boolean) => {
      const current = filesRef.current
      const remaining = current.filter((file) => !paths(file.path))
      removeDrafts(projectId, paths)
      setFiles(remaining)
      setActivePath((active) => {
        if (active === null || remaining.some((file) => file.path === active)) return active
        const index = current.findIndex((file) => file.path === active)
        const after = current.slice(index + 1).find((file) => !paths(file.path))
        const before = current.slice(0, index).reverse().find((file) => !paths(file.path))
        return (after ?? before)?.path ?? null
      })
    },
    [projectId],
  )

  const closeFile = useCallback((path: string) => close((p) => p === path), [close])

  // Un fișier sau un director șters din arbore: tot ce era în el se închide.
  const closeDeleted = useCallback(
    (deletedPath: string) => close((p) => isSameOrInside(p, deletedPath)),
    [close],
  )

  // Utilizatorul a ales să plece fără să salveze.
  const discardAll = useCallback(() => removeDrafts(projectId, () => true), [projectId])

  const edit = useCallback(
    (path: string, content: string) => {
      const file = filesRef.current.find((f) => f.path === path)
      if (!file) return
      if (content === file.saved) removeDrafts(projectId, (p) => p === path)
      else writeDraft(projectId, path, content)
      update(file.id, { content, saveError: null })
    },
    [projectId, update],
  )

  const save = useCallback(
    async (path: string) => {
      const file = filesRef.current.find((f) => f.path === path)
      if (!file || file.status !== 'ready' || file.saving || !isDirty(file)) return
      const { id, content } = file
      update(id, { saving: true, saveError: null })
      try {
        await filesApi.save(projectId, path, content)
        // Ce s-a scris între timp rămâne nesalvat (și păstrat ca draft).
        if (filesRef.current.find((f) => f.id === id)?.content === content) {
          removeDrafts(projectId, (p) => p === path)
        }
        update(id, { saving: false, saved: content, restored: false })
      } catch (err) {
        update(id, { saving: false, saveError: errorMessage(err) })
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

  return {
    files,
    active,
    activePath,
    setActivePath,
    open,
    closeFile,
    closeDeleted,
    discardAll,
    edit,
    save,
    retry,
    dirtyPaths,
  }
}
