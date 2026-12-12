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
  // 'conflict': există modificări nesalvate recuperate, dar fișierul s-a schimbat
  // pe server de când au fost făcute; utilizatorul alege ce păstrează.
  status: 'loading' | 'ready' | 'error' | 'conflict'
  // Ce e pe server; `content` diferit înseamnă modificări nesalvate.
  saved: string
  // Amprenta lui `saved`, păstrată în copia de rezervă în locul textului întreg.
  savedHash: string
  content: string
  // Modificările recuperate, cât timp fila e în 'conflict'.
  draft: string | null
  error: string | null
  saving: boolean
  saveError: string | null
  // Modificările nesalvate au fost recuperate din acest tab (ex. după o reautentificare).
  restored: boolean
}

const errorMessage = (err: unknown) =>
  err instanceof ApiError ? err.message : 'Could not reach the server.'

export const isDirty = (file: OpenFile) => file.status === 'ready' && file.content !== file.saved

// ---------- Copii de rezervă ale modificărilor nesalvate ----------
//
// Se țin în sessionStorage (doar în acest tab), ca să nu se piardă dacă sesiunea
// expiră sau pagina se reîncarcă. Fiecare copie ține și amprenta versiunii de pe
// server de la care a pornit (`baseHash`, nu textul întreg, ca să nu dublăm
// spațiul ocupat): dacă fișierul s-a schimbat între timp, nu o punem peste
// versiunea nouă fără să întrebăm. Stocarea poate lipsi sau fi plină: atunci
// editorul merge la fel, doar fără copie.

interface Draft {
  baseHash: string
  content: string
}

// Amprentă rapidă (cyrb53), nu criptografică: doar compară două versiuni ale
// aceluiași fișier, deci o coliziune e practic imposibilă.
export function hashText(text: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return `${text.length}:${(4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)}`
}

const DRAFT_WRITE_DELAY_MS = 400
const draftKey = (projectId: string, path: string) => `cloud-ide:draft:${projectId}:${path}`
const draftPrefix = (projectId: string) => `cloud-ide:draft:${projectId}:`

function readDraft(projectId: string, path: string): Draft | null {
  try {
    const raw = sessionStorage.getItem(draftKey(projectId, path))
    if (raw === null) return null
    const draft = JSON.parse(raw) as Partial<Draft>
    return typeof draft.baseHash === 'string' && typeof draft.content === 'string'
      ? { baseHash: draft.baseHash, content: draft.content }
      : null
  } catch {
    return null
  }
}

function writeDraft(projectId: string, path: string, draft: Draft) {
  const key = draftKey(projectId, path)
  try {
    sessionStorage.setItem(key, JSON.stringify(draft))
  } catch {
    // Cotă plină: o copie mai veche ar fi luată drept cea actuală, deci o ștergem.
    try {
      sessionStorage.removeItem(key)
    } catch {
      // Stocarea nu e disponibilă deloc.
    }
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

  // Copiile se scriu cu o mică întârziere (un fișier poate avea 2 MB, nu-l
  // serializăm la fiecare tastă). Cele încă nescrise sunt aici.
  const pendingDrafts = useRef(new Map<string, Draft>())
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // O salvare care se termină după ce utilizatorul a plecat din proiect sau a
  // renunțat la modificări nu mai scrie copii de rezervă.
  const alive = useRef(true)
  const discardedIds = useRef(new Set<number>())

  const flushDrafts = useCallback(() => {
    if (draftTimer.current) clearTimeout(draftTimer.current)
    draftTimer.current = null
    for (const [path, draft] of pendingDrafts.current) writeDraft(projectId, path, draft)
    pendingDrafts.current.clear()
  }, [projectId])

  const scheduleDraft = useCallback(
    (path: string, draft: Draft) => {
      pendingDrafts.current.set(path, draft)
      if (!draftTimer.current) draftTimer.current = setTimeout(flushDrafts, DRAFT_WRITE_DELAY_MS)
    },
    [flushDrafts],
  )

  const dropDrafts = useCallback(
    (matches: (path: string) => boolean) => {
      for (const path of [...pendingDrafts.current.keys()]) {
        if (matches(path)) pendingDrafts.current.delete(path)
      }
      removeDrafts(projectId, matches)
    },
    [projectId],
  )

  // Ce n-a apucat să fie scris se scrie la plecarea din pagină sau din proiect.
  useEffect(() => {
    alive.current = true
    window.addEventListener('pagehide', flushDrafts)
    return () => {
      window.removeEventListener('pagehide', flushDrafts)
      flushDrafts()
      alive.current = false
    }
  }, [flushDrafts])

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
          const savedHash = hashText(content)
          if (!draft || draft.content === content) {
            if (draft) dropDrafts((p) => p === path)
            update(id, { status: 'ready', saved: content, savedHash, content, error: null })
          } else if (draft.baseHash === savedHash) {
            update(id, {
              status: 'ready',
              saved: content,
              savedHash,
              content: draft.content,
              error: null,
              restored: true,
            })
          } else {
            update(id, { status: 'conflict', saved: content, savedHash, content, draft: draft.content, error: null })
          }
        },
        (err: unknown) => update(id, { status: 'error', error: errorMessage(err) }),
      )
    },
    [projectId, update, dropDrafts],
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
        savedHash: '',
        content: '',
        draft: null,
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

  // Fișierul s-a schimbat pe server de când au fost făcute modificările recuperate.
  const resolveConflict = useCallback(
    (path: string, keepMine: boolean) => {
      const file = filesRef.current.find((f) => f.path === path)
      if (!file || file.status !== 'conflict' || file.draft === null) return
      if (keepMine) {
        writeDraft(projectId, path, { baseHash: file.savedHash, content: file.draft })
        update(file.id, { status: 'ready', content: file.draft, draft: null, restored: true })
      } else {
        dropDrafts((p) => p === path)
        update(file.id, { status: 'ready', content: file.saved, draft: null })
      }
    },
    [projectId, update, dropDrafts],
  )

  // Fila activă devine vecina din dreapta (sau din stânga, dacă era ultima).
  // `fileIsGone`: fișierul a fost șters, deci și copiile lui. Altfel se șterg doar
  // copiile filelor gata (cu modificări nesalvate se cere confirmare); ale unei file
  // care încă se încarcă, n-a putut fi citită sau e în conflict rămân.
  const close = useCallback(
    (paths: (path: string) => boolean, fileIsGone: boolean) => {
      const current = filesRef.current
      const closing = current.filter((file) => paths(file.path))
      const remaining = current.filter((file) => !paths(file.path))
      dropDrafts(
        fileIsGone ? paths : (p) => closing.some((file) => file.path === p && file.status === 'ready'),
      )
      setFiles(remaining)
      setActivePath((active) => {
        if (active === null || remaining.some((file) => file.path === active)) return active
        const index = current.findIndex((file) => file.path === active)
        const after = current.slice(index + 1).find((file) => !paths(file.path))
        const before = current.slice(0, index).reverse().find((file) => !paths(file.path))
        return (after ?? before)?.path ?? null
      })
    },
    [dropDrafts],
  )

  const closeFile = useCallback((path: string) => close((p) => p === path, false), [close])

  // Un fișier sau un director șters din arbore: tot ce era în el se închide.
  const closeDeleted = useCallback(
    (deletedPath: string) => close((p) => isSameOrInside(p, deletedPath), true),
    [close],
  )

  // US09: a file or folder was renamed or moved. Its open tabs stay open
  // under the new path, with their unsaved changes and drafts.
  const relocate = useCallback(
    (oldPath: string, newPath: string) => {
      const moved = (p: string) => isSameOrInside(p, oldPath)
      const to = (p: string) => newPath + p.slice(oldPath.length)
      flushDrafts()
      for (const file of filesRef.current) {
        if (!moved(file.path)) continue
        const draft = readDraft(projectId, file.path)
        if (draft) {
          removeDrafts(projectId, (p) => p === file.path)
          writeDraft(projectId, to(file.path), draft)
        }
      }
      setFiles((prev) =>
        prev.map((file) => {
          if (!moved(file.path)) return file
          const path = to(file.path)
          return { ...file, path, name: path.slice(path.lastIndexOf('/') + 1) }
        }),
      )
      setActivePath((active) => (active !== null && moved(active) ? to(active) : active))
    },
    [projectId, flushDrafts],
  )

  // Utilizatorul a ales să plece fără să salveze: renunță la fișierele deschise
  // cu modificări nesalvate (cele numărate în fereastra de confirmare).
  const discardDirty = useCallback(() => {
    const dirty = filesRef.current.filter(isDirty)
    for (const file of dirty) discardedIds.current.add(file.id)
    const paths = new Set(dirty.map((file) => file.path))
    dropDrafts((p) => paths.has(p))
  }, [dropDrafts])

  const edit = useCallback(
    (path: string, content: string) => {
      const file = filesRef.current.find((f) => f.path === path)
      if (!file) return
      if (content === file.saved) {
        dropDrafts((p) => p === path)
        update(file.id, { content, saveError: null, restored: false })
      } else {
        scheduleDraft(path, { baseHash: file.savedHash, content })
        update(file.id, { content, saveError: null })
      }
    },
    [update, dropDrafts, scheduleDraft],
  )

  const save = useCallback(
    async (path: string) => {
      const file = filesRef.current.find((f) => f.path === path)
      if (!file || file.status !== 'ready' || file.saving) return false
      if (!isDirty(file)) return true
      const { id, content } = file
      update(id, { saving: true, saveError: null })
      try {
        await filesApi.save(projectId, path, content)
        const savedHash = hashText(content)
        // Copiile se ating doar dacă fila e tot cea deschisă și utilizatorul n-a
        // renunțat între timp; altfel ar reînvia ce a aruncat sau ar șterge copia
        // unei file redeschise pentru aceeași cale.
        const now = filesRef.current.find((f) => f.id === id)
        const contentUnchanged = now?.content === content
        if (alive.current && now && !discardedIds.current.has(id)) {
          // Ce s-a scris între timp rămâne nesalvat, cu noua versiune ca bază.
          if (now.content !== content) scheduleDraft(path, { baseHash: savedHash, content: now.content })
          else dropDrafts((p) => p === path)
        }
        update(id, { saving: false, saved: content, savedHash, restored: false })
        return contentUnchanged
      } catch (err) {
        update(id, { saving: false, saveError: errorMessage(err) })
        return false
      }
    },
    [projectId, update, dropDrafts, scheduleDraft],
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
    relocate,
    discardDirty,
    resolveConflict,
    edit,
    save,
    retry,
    dirtyPaths,
  }
}
