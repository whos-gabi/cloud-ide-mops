import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type Dispatch,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  type SetStateAction,
} from 'react'
import { ApiError } from '../api/client'
import { filesApi } from '../api/files.api'
import {
  ROOT_PATH,
  isSameOrInside,
  parentPath,
  sortEntries,
  type FileEntry,
  type FileEntryType,
} from '../types/file'
import { ConfirmDialog } from './ConfirmDialog'
import { ContextMenu, type ContextMenuItem } from './ContextMenu'
import {
  ChevronIcon,
  CollapseAllIcon,
  FileIcon,
  FilePlusIcon,
  FolderIcon,
  FolderPlusIcon,
  RefreshIcon,
} from './icons'

interface DirectoryState {
  status: 'loading' | 'ready' | 'error'
  entries: FileEntry[]
  error?: string
}

/** Rândul în care utilizatorul scrie numele unui element nou. */
interface Draft {
  parent: string
  type: FileEntryType
}

interface FileTreeProps {
  projectId: string
  projectName: string
  selected: FileEntry | null
  onSelect: Dispatch<SetStateAction<FileEntry | null>>
  // US07: fișierele cu modificări nesalvate în editor, marcate în arbore.
  modifiedPaths?: ReadonlySet<string>
  // După ștergere, ca editorul să închidă fișierele care nu mai există.
  onDeleted?: (entry: FileEntry) => void
  // US09: after a rename or move, so open tabs follow the file.
  onMoved?: (from: string, to: string) => void
  // Bumped when files may have changed outside the explorer (e.g. a command in
  // the terminal, issue #32): every shown folder is loaded again.
  refreshSignal?: number
  // US21 (RF11): read-only visitor view disables create, rename, move, and delete.
  readOnly?: boolean
  // Optional custom directory loader (e.g. public shared token endpoint).
  listEntries?: (path: string) => Promise<{ path: string; entries: FileEntry[] }>
}

const NETWORK_ERROR = 'Could not reach the server.'

function errorMessage(err: unknown) {
  return err instanceof ApiError ? err.message : NETWORK_ERROR
}

/** Unde se creează elementele noi: în directorul selectat, lângă fișierul selectat sau în rădăcină. */
function targetDirectory(selected: FileEntry | null) {
  if (!selected) return ROOT_PATH
  return selected.type === 'directory' ? selected.path : parentPath(selected.path)
}

function locationLabel(directory: string) {
  return directory === ROOT_PATH ? 'the project root' : `${directory}/`
}

/** Where a dragged item lands when dropped on `entry` (null = the root). */
function dropDirectory(entry: FileEntry | null) {
  if (!entry) return ROOT_PATH
  return entry.type === 'directory' ? entry.path : parentPath(entry.path)
}

/** A move that changes something and doesn't put a folder inside itself. */
function canMoveInto(item: FileEntry, directory: string) {
  return parentPath(item.path) !== directory && !(item.type === 'directory' && isSameOrInside(directory, item.path))
}

/** Indentarea unui rând după adâncime; `extra` aliniază textul cu numele elementelor. */
function indent(depth: number, extra = 0) {
  return `${0.5 + depth * 0.9 + extra}rem`
}

export function FileTree({
  projectId,
  projectName,
  selected,
  onSelect,
  modifiedPaths,
  onDeleted,
  onMoved,
  refreshSignal = 0,
  readOnly = false,
  listEntries,
}: FileTreeProps) {
  const [dirs, setDirs] = useState<Record<string, DirectoryState>>({
    [ROOT_PATH]: { status: 'loading', entries: [] },
  })
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set())
  const [draft, setDraft] = useState<Draft | null>(null)
  const [draftName, setDraftName] = useState('')
  const [draftError, setDraftError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [recentPath, setRecentPath] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<FileEntry | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  // US09: the item being renamed in place, and moves (rename or drag and drop).
  const [renaming, setRenaming] = useState<FileEntry | null>(null)
  const [renameName, setRenameName] = useState('')
  const [renameError, setRenameError] = useState<string | null>(null)
  const [moving, setMoving] = useState(false)
  const [moveError, setMoveError] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const dragged = useRef<FileEntry | null>(null)
  const renameInputRef = useRef<HTMLInputElement>(null)
  const renameErrorId = useId()
  // Right-click menu: on an item, or on the empty space (entry null = root).
  const [menu, setMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null)

  const titleId = useId()
  const draftErrorId = useId()
  const treeRef = useRef<HTMLUListElement>(null)
  const draftInputRef = useRef<HTMLInputElement>(null)
  // Ultima cerere pornită pentru fiecare director; răspunsurile mai vechi sunt ignorate.
  const latestRequest = useRef(new Map<string, number>())
  const requestCounter = useRef(0)
  // Elementul care primește focusul după următoarea randare ('' = primul din arbore).
  const pendingFocus = useRef<string | null>(null)
  // Unde revine focusul când utilizatorul renunță (Esc / „Anulează”).
  const returnFocus = useRef<HTMLElement | null>(null)
  const pointerDown = useRef(false)

  const fetchDirectory = useCallback(
    (path: string) => {
      const requestId = ++requestCounter.current
      latestRequest.current.set(path, requestId)
      const isLatest = () => latestRequest.current.get(path) === requestId
      const request = listEntries ? listEntries(path) : filesApi.list(projectId, path)

      request.then(
        ({ entries }) => {
          if (!isLatest()) return
          setDirs((prev) => ({ ...prev, [path]: { status: 'ready', entries } }))
        },
        (err: unknown) => {
          if (!isLatest()) return
          setDirs((prev) => ({
            ...prev,
            [path]: { status: 'error', entries: prev[path]?.entries ?? [], error: errorMessage(err) },
          }))
        },
      )
    },
    [listEntries, projectId],
  )

  // Un director deja încărcat rămâne vizibil cât timp îl reîncărcăm.
  const loadDirectory = useCallback(
    (path: string) => {
      setDirs((prev) => {
        const current = prev[path]
        if (current?.status === 'ready') return prev
        return { ...prev, [path]: { status: 'loading', entries: current?.entries ?? [] } }
      })
      fetchDirectory(path)
    },
    [fetchDirectory],
  )

  useEffect(() => {
    const requests = latestRequest.current
    fetchDirectory(ROOT_PATH)
    return () => requests.clear()
  }, [fetchDirectory])

  useEffect(() => {
    const down = () => {
      pointerDown.current = true
    }
    const up = () => {
      pointerDown.current = false
    }
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('pointerup', up, true)
    window.addEventListener('pointercancel', up, true)
    return () => {
      window.removeEventListener('pointerdown', down, true)
      window.removeEventListener('pointerup', up, true)
      window.removeEventListener('pointercancel', up, true)
    }
  }, [])

  useEffect(() => {
    if (draft && !creating) draftInputRef.current?.focus()
  }, [draft, creating])

  // The name is selected without its extension, like in VS Code.
  useEffect(() => {
    const input = renameInputRef.current
    if (!renaming || !input) return
    input.focus()
    const dot = renaming.type === 'file' ? renaming.name.lastIndexOf('.') : -1
    input.setSelectionRange(0, dot > 0 ? dot : renaming.name.length)
  }, [renaming])

  useEffect(() => {
    const path = pendingFocus.current
    const tree = treeRef.current
    if (path === null || !tree) return
    pendingFocus.current = null
    const item = tree.querySelector<HTMLElement>(
      path === ROOT_PATH ? '.tree-label' : `.tree-label[data-path="${CSS.escape(path)}"]`,
    )
    ;(item ?? tree).focus()
  })

  const expandDirectory = (path: string) => {
    setExpanded((prev) => (prev.has(path) ? prev : new Set(prev).add(path)))
    const dir = dirs[path]
    if (!dir || dir.status === 'error') loadDirectory(path)
  }

  const collapseDirectory = (path: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      next.delete(path)
      return next
    })
    // Un rând de creare ascuns n-ar mai putea fi completat.
    if (!creating) setDraft((current) => (current && isSameOrInside(current.parent, path) ? null : current))
  }

  /** Deschide directorul și toate directoarele părinte, ca să fie vizibil. */
  const revealDirectory = (path: string) => {
    if (path === ROOT_PATH) return
    const parts = path.split('/')
    parts.forEach((_, i) => expandDirectory(parts.slice(0, i + 1).join('/')))
  }

  const handleItemClick = (entry: FileEntry) => {
    onSelect(entry)
    setRecentPath(null)
    if (entry.type !== 'directory') return
    if (expanded.has(entry.path)) collapseDirectory(entry.path)
    else expandDirectory(entry.path)
  }

  // ---------- Creare ----------

  const startCreate = (type: FileEntryType, parent = targetDirectory(selected)) => {
    if (readOnly) return
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setDraft({ parent, type })
    setDraftName('')
    setDraftError(null)
    revealDirectory(parent)
  }

  const cancelDraft = () => {
    setDraft(null)
    setDraftName('')
    setDraftError(null)
    if (returnFocus.current?.isConnected) returnFocus.current.focus()
  }

  const handleDraftBlur = () => {
    if (draftName.trim() || creating) return
    const blurred = draft
    const cancel = () => setDraft((current) => (current === blurred ? null : current))
    if (pointerDown.current) {
      // Renunțăm abia după clic: altfel rândurile de dedesubt urcă sub cursor și clicul se pierde.
      window.addEventListener('pointerup', () => setTimeout(cancel), { once: true })
    } else {
      cancel()
    }
  }

  const submitDraft = async () => {
    if (!draft || creating || readOnly) return
    const name = draftName.trim()
    if (!name) {
      setDraftError('Enter a name.')
      return
    }

    const { parent, type } = draft
    setCreating(true)
    setDraftError(null)

    try {
      const { entry } = await filesApi.create(projectId, { parent, name, type })
      // Îl arătăm imediat, apoi reîncărcăm doar directorul în care l-am creat.
      setDirs((prev) => {
        const next = { ...prev }
        const dir = next[parent]
        if (dir) {
          next[parent] = {
            ...dir,
            entries: sortEntries([...dir.entries.filter((e) => e.path !== entry.path), entry]),
          }
        }
        if (entry.type === 'directory') next[entry.path] = { status: 'ready', entries: [] }
        return next
      })
      loadDirectory(parent)
      revealDirectory(parent)
      setDraft(null)
      setDraftName('')
      setRecentPath(entry.path)
      pendingFocus.current = entry.path
      onSelect(entry)
    } catch (err) {
      setDraftError(err instanceof ApiError ? (err.fields?.name ?? err.message) : NETWORK_ERROR)
    } finally {
      setCreating(false)
    }
  }

  const handleDraftKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // Enter/Esc care confirmă sau anulează o compunere IME aparțin IME-ului
    // (keyCode 229: Safari termină compunerea înainte de keydown).
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    if (e.key === 'Enter') {
      e.preventDefault()
      void submitDraft()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      if (!creating) cancelDraft()
    }
  }

  // ---------- Ștergere ----------

  const requestDelete = (entry: FileEntry) => {
    if (readOnly) return
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setDeleteError(null)
    setPendingDelete(entry)
  }

  const cancelDelete = () => {
    setPendingDelete(null)
    setDeleteError(null)
    if (returnFocus.current?.isConnected) returnFocus.current.focus()
  }

  const removeFromTree = (entry: FileEntry) => {
    const parent = parentPath(entry.path)
    const isGone = (path: string) => isSameOrInside(path, entry.path)

    // Răspunsurile încă pe drum pentru directoarele șterse nu mai contează.
    for (const path of [...latestRequest.current.keys()]) {
      if (isGone(path)) latestRequest.current.delete(path)
    }
    setDirs((prev) => {
      const next: Record<string, DirectoryState> = {}
      for (const [path, dir] of Object.entries(prev)) {
        if (!isGone(path)) next[path] = dir
      }
      const parentDir = next[parent]
      if (parentDir) {
        next[parent] = { ...parentDir, entries: parentDir.entries.filter((e) => e.path !== entry.path) }
      }
      return next
    })
    setExpanded((prev) => new Set([...prev].filter((path) => !isGone(path))))
    setDraft((current) => (current && isGone(current.parent) ? null : current))
    onSelect((current) => (current && isGone(current.path) ? null : current))
    onDeleted?.(entry)
    setPendingDelete(null)
    pendingFocus.current = parent
    loadDirectory(parent)
  }

  const confirmDelete = async () => {
    const entry = pendingDelete
    if (!entry || deleting || readOnly) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await filesApi.remove(projectId, entry.path, entry.type)
      removeFromTree(entry)
    } catch (err) {
      // A dispărut deja: rezultatul e același, îl scoatem din arbore.
      if (err instanceof ApiError && err.code === 'PATH_NOT_FOUND') removeFromTree(entry)
      else setDeleteError(errorMessage(err))
    } finally {
      setDeleting(false)
    }
  }

  // ---------- Redenumire și mutare (US09) ----------

  // Shows `entry` at `to` right away: cached folders under it are dropped and
  // both parents reloaded, open folders stay open under the new path.
  const relocateInTree = (entry: FileEntry, to: string, name: string) => {
    const from = entry.path
    const oldParent = parentPath(from)
    const newParent = parentPath(to)
    const inside = (path: string) => isSameOrInside(path, from)
    const rebase = (path: string) => to + path.slice(from.length)

    for (const path of [...latestRequest.current.keys()]) {
      if (inside(path)) latestRequest.current.delete(path)
    }
    setDirs((prev) => {
      const next: Record<string, DirectoryState> = {}
      for (const [path, dir] of Object.entries(prev)) {
        if (!inside(path)) next[path] = dir
      }
      const before = next[oldParent]
      if (before) next[oldParent] = { ...before, entries: before.entries.filter((e) => e.path !== from) }
      const after = next[newParent]
      if (after) {
        next[newParent] = {
          ...after,
          entries: sortEntries([...after.entries.filter((e) => e.path !== to), { ...entry, name, path: to }]),
        }
      }
      return next
    })
    const wasOpen = [...expanded].filter(inside)
    setExpanded((prev) => new Set([...prev].map((path) => (inside(path) ? rebase(path) : path))))
    onSelect((current) =>
      current && inside(current.path)
        ? { ...current, path: rebase(current.path), name: current.path === from ? name : current.name }
        : current,
    )
    onMoved?.(from, to)
    loadDirectory(oldParent)
    if (newParent !== oldParent) loadDirectory(newParent)
    for (const path of wasOpen) loadDirectory(rebase(path))
    revealDirectory(newParent)
    setRecentPath(to)
    pendingFocus.current = to
  }

  const moveEntry = async (entry: FileEntry, parent: string, name: string): Promise<boolean> => {
    if (readOnly) return false
    setMoving(true)
    setMoveError(null)
    try {
      const { entry: moved } = await filesApi.move(projectId, { path: entry.path, parent, name })
      relocateInTree(entry, moved.path, moved.name)
      return true
    } catch (err) {
      const message = err instanceof ApiError ? (err.fields?.name ?? err.message) : NETWORK_ERROR
      if (renaming) setRenameError(message)
      else setMoveError(message)
      return false
    } finally {
      setMoving(false)
    }
  }

  const startRename = (entry: FileEntry) => {
    if (readOnly) return
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setMoveError(null)
    setRenameError(null)
    setRenameName(entry.name)
    setRenaming(entry)
  }

  const cancelRename = () => {
    setRenaming(null)
    setRenameError(null)
    if (returnFocus.current?.isConnected) returnFocus.current.focus()
  }

  const submitRename = async () => {
    if (!renaming || moving || readOnly) return
    const name = renameName.trim()
    if (!name) {
      setRenameError('Enter a name.')
      return
    }
    if (name === renaming.name) {
      cancelRename()
      return
    }
    if (await moveEntry(renaming, parentPath(renaming.path), name)) setRenaming(null)
  }

  const handleRenameKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    e.stopPropagation()
    if (e.key === 'Enter') {
      e.preventDefault()
      void submitRename()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      if (!moving) cancelRename()
    }
  }

  // Drag and drop: onto a folder, onto a file (its folder) or the empty space (the root).
  const handleDragStart = (e: DragEvent, entry: FileEntry) => {
    if (readOnly) return
    dragged.current = entry
    setMoveError(null)
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', entry.path)
  }

  const handleDragOver = (e: DragEvent, target: FileEntry | null) => {
    if (readOnly) return
    const item = dragged.current
    const directory = dropDirectory(target)
    if (!item || moving || !canMoveInto(item, directory)) return
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = 'move'
    if (dropTarget !== directory) setDropTarget(directory)
  }

  const handleDrop = (e: DragEvent, target: FileEntry | null) => {
    if (readOnly) return
    const item = dragged.current
    const directory = dropDirectory(target)
    setDropTarget(null)
    dragged.current = null
    if (!item || moving || !canMoveInto(item, directory)) return
    e.preventDefault()
    e.stopPropagation()
    void moveEntry(item, directory, item.name)
  }

  const handleDragEnd = () => {
    dragged.current = null
    setDropTarget(null)
  }

  const findEntry = (path: string) =>
    dirs[parentPath(path)]?.entries.find((entry) => entry.path === path) ?? null

  // Reloads every folder that is shown, keeping what is already there.
  const refresh = () => {
    for (const path of [ROOT_PATH, ...expanded]) fetchDirectory(path)
  }

  const refreshRef = useRef(refresh)
  useEffect(() => {
    refreshRef.current = refresh
  })
  useEffect(() => {
    if (refreshSignal > 0) refreshRef.current()
  }, [refreshSignal])

  const collapseAll = () => {
    if (!creating) setDraft(null)
    setExpanded(new Set())
  }

  const openMenu = (e: MouseEvent, entry: FileEntry | null) => {
    e.preventDefault()
    e.stopPropagation()
    if (entry) onSelect(entry)
    else onSelect(null)
    const items = menuItems(entry)
    if (items.length > 0) {
      setMenu({ x: e.clientX, y: e.clientY, items })
    }
  }

  const menuItems = (entry: FileEntry | null): ContextMenuItem[] => {
    if (readOnly) {
      if (!entry) return []
      return [{ label: 'Copy Path', onSelect: () => void navigator.clipboard?.writeText(entry.path) }]
    }
    const parent = entry ? (entry.type === 'directory' ? entry.path : parentPath(entry.path)) : ROOT_PATH
    const items: ContextMenuItem[] = [
      { label: 'New File…', onSelect: () => startCreate('file', parent) },
      { label: 'New Folder…', onSelect: () => startCreate('directory', parent) },
    ]
    if (entry) {
      items.push(
        { separator: true },
        { label: 'Copy Path', onSelect: () => void navigator.clipboard?.writeText(entry.path) },
        { separator: true },
        { label: 'Rename…', shortcut: 'F2', onSelect: () => startRename(entry) },
        { label: 'Delete', shortcut: 'Del', danger: true, onSelect: () => requestDelete(entry) },
      )
    }
    return items
  }

  // ---------- Tastatură ----------

  const handleTreeKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const current = e.target
    if (!(current instanceof HTMLButtonElement) || !current.classList.contains('tree-label')) return

    const items = Array.from(treeRef.current?.querySelectorAll<HTMLButtonElement>('.tree-label') ?? [])
    const index = items.indexOf(current)
    const path = current.dataset.path ?? ''
    const isDirectory = current.dataset.type === 'directory'
    const next = items[index + 1]

    switch (e.key) {
      case 'ArrowDown':
        next?.focus()
        break
      case 'ArrowUp':
        items[index - 1]?.focus()
        break
      case 'Home':
        items[0]?.focus()
        break
      case 'End':
        items[items.length - 1]?.focus()
        break
      case 'ArrowRight':
        if (!isDirectory) break
        if (!expanded.has(path)) expandDirectory(path)
        else if (next?.dataset.path?.startsWith(`${path}/`)) next.focus()
        break
      // Fără selecție, „Fișier nou” / „Director nou” creează din nou în rădăcină.
      case 'Escape':
        onSelect(null)
        break
      case 'Delete': {
        if (readOnly) return
        const entry = findEntry(path)
        if (entry) requestDelete(entry)
        break
      }
      case 'F2': {
        if (readOnly) return
        const entry = findEntry(path)
        if (entry) startRename(entry)
        break
      }
      case 'ArrowLeft': {
        if (isDirectory && expanded.has(path)) {
          collapseDirectory(path)
          break
        }
        const parent = parentPath(path)
        items.find((item) => item.dataset.path === parent)?.focus()
        break
      }
      default:
        return
    }
    e.preventDefault()
  }

  // ---------- Randare ----------

  const renderDraft = (depth: number) => {
    if (!draft || readOnly) return null
    const kind = draft.type === 'file' ? 'file' : 'folder'
    const where = locationLabel(draft.parent)

    return (
      <li className="tree-draft">
        <div className="tree-draft-row" style={{ paddingLeft: indent(depth) }}>
          <span className="tree-chevron" />
          {draft.type === 'directory' ? (
            <FolderIcon className="tree-icon is-folder" />
          ) : (
            <FileIcon className="tree-icon" />
          )}
          <input
            ref={draftInputRef}
            className="tree-input"
            type="text"
            autoComplete="off"
            spellCheck={false}
            value={draftName}
            aria-label={`New ${kind} name in ${where}`}
            aria-invalid={draftError ? true : undefined}
            aria-describedby={draftError ? draftErrorId : undefined}
            disabled={creating}
            onChange={(e) => {
              setDraftName(e.target.value)
              if (draftError) setDraftError(null)
            }}
            onKeyDown={handleDraftKeyDown}
            onBlur={handleDraftBlur}
          />
          {creating && <span className="spinner tree-spinner" aria-hidden="true" />}
        </div>
        {draftError && (
          <p
            id={draftErrorId}
            className="field-error tree-draft-error"
            role="alert"
            style={{ paddingLeft: indent(depth, 1.85) }}
          >
            {draftError}
          </p>
        )}
      </li>
    )
  }

  const renderEntry = (entry: FileEntry, depth: number) => {
    const isDirectory = entry.type === 'directory'
    const isExpanded = isDirectory && expanded.has(entry.path)
    const isSelected = selected?.path === entry.path
    const isDropTarget = isDirectory && dropTarget === entry.path
    const rowClass = `tree-row${isSelected ? ' is-selected' : ''}${entry.path === recentPath ? ' is-new' : ''}${
      isDropTarget ? ' is-drop-target' : ''
    }`

    if (!readOnly && renaming?.path === entry.path) {
      return (
        <li key={entry.path} className="tree-draft">
          <div className="tree-draft-row" style={{ paddingLeft: indent(depth) }}>
            <span className="tree-chevron" />
            {isDirectory ? <FolderIcon className="tree-icon is-folder" /> : <FileIcon className="tree-icon" />}
            <input
              ref={renameInputRef}
              className="tree-input"
              type="text"
              autoComplete="off"
              spellCheck={false}
              value={renameName}
              aria-label={`Rename ${entry.name}`}
              aria-invalid={renameError ? true : undefined}
              aria-describedby={renameError ? renameErrorId : undefined}
              disabled={moving}
              onChange={(e) => {
                setRenameName(e.target.value)
                if (renameError) setRenameError(null)
              }}
              onKeyDown={handleRenameKeyDown}
              onBlur={() => {
                if (!moving && !renameError) void submitRename()
              }}
            />
            {moving && <span className="spinner tree-spinner" aria-hidden="true" />}
          </div>
          {renameError && (
            <p id={renameErrorId} className="field-error tree-draft-error" role="alert" style={{ paddingLeft: indent(depth, 1.85) }}>
              {renameError}
            </p>
          )}
          {isExpanded && <ul className="tree-group">{renderChildren(entry.path, depth + 1)}</ul>}
        </li>
      )
    }

    return (
      <li key={entry.path} className="tree-item">
        <div
          className={rowClass}
          onDragOver={(e) => handleDragOver(e, entry)}
          onDragLeave={() => {
            if (dropTarget === entry.path) setDropTarget(null)
          }}
          onDrop={(e) => handleDrop(e, entry)}
        >
          <button
            draggable={!readOnly && !moving}
            onDragStart={(e) => handleDragStart(e, entry)}
            onDragEnd={handleDragEnd}
            type="button"
            className="tree-label"
            style={{ paddingLeft: indent(depth) }}
            data-path={entry.path}
            data-type={entry.type}
            title={entry.path}
            // Stările sunt pe butonul care primește focusul, ca cititoarele de
            // ecran să le anunțe.
            aria-expanded={isDirectory ? isExpanded : undefined}
            aria-current={isSelected ? 'true' : undefined}
            onClick={() => handleItemClick(entry)}
            onContextMenu={(e) => openMenu(e, entry)}
          >
            <span className={`tree-chevron${isExpanded ? ' is-open' : ''}`}>
              {isDirectory && <ChevronIcon />}
            </span>
            {isDirectory ? (
              <FolderIcon open={isExpanded} className="tree-icon is-folder" />
            ) : (
              <FileIcon className="tree-icon" />
            )}
            <span className="tree-name">{entry.name}</span>
            {modifiedPaths?.has(entry.path) && (
              <span className="modified-dot" title="Unsaved changes">
                <span className="sr-only">(unsaved)</span>
              </span>
            )}
          </button>
        </div>
        {isExpanded && (
          <ul className="tree-group">
            {renderChildren(entry.path, depth + 1)}
          </ul>
        )}
      </li>
    )
  }

  function renderChildren(path: string, depth: number) {
    const dir = dirs[path]
    const entries = dir?.entries ?? []
    const isRoot = path === ROOT_PATH
    const draftHere = !readOnly && draft?.parent === path
    // Mesajele din rădăcină au stil propriu; în directoare se aliniază cu numele copiilor.
    const statusProps = isRoot
      ? { className: 'tree-status is-root' }
      : { className: 'tree-status', style: { paddingLeft: indent(depth, 1.85) } }

    return (
      <>
        {draftHere && renderDraft(depth)}
        {entries.map((entry) => renderEntry(entry, depth))}
        {(!dir || dir.status === 'loading') && (
          <li {...statusProps}>
            <span className="spinner" aria-hidden="true" />
            {isRoot ? 'Loading files…' : 'Loading…'}
          </li>
        )}
        {dir?.status === 'error' && (
          <li {...statusProps} className={`${statusProps.className} is-error`}>
            <span role="alert">{dir.error}</span>
            <button type="button" className="alert-action" onClick={() => loadDirectory(path)}>
              Try again
            </button>
          </li>
        )}
        {dir?.status === 'ready' && entries.length === 0 && !draftHere && (
          <li {...statusProps} className={`${statusProps.className} is-muted`}>
            {isRoot ? 'This project has no files.' : 'Empty'}
          </li>
        )}
      </>
    )
  }

  const target = locationLabel(targetDirectory(selected))

  return (
    <section className="explorer" aria-labelledby={titleId}>
      <div className="explorer-header">
        <h2 id={titleId} className="explorer-title" title={projectName}>
          {projectName}
        </h2>
        <div className="explorer-actions">
          {!readOnly && (
            <>
              <button
                type="button"
                className="icon-button"
                aria-label={`New file in ${target}`}
                title="New File…"
                onClick={() => startCreate('file')}
                disabled={creating}
              >
                <FilePlusIcon />
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label={`New folder in ${target}`}
                title="New Folder…"
                onClick={() => startCreate('directory')}
                disabled={creating}
              >
                <FolderPlusIcon />
              </button>
            </>
          )}
          <button type="button" className="icon-button" aria-label="Refresh explorer" title="Refresh Explorer" onClick={refresh}>
            <RefreshIcon />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Collapse folders"
            title="Collapse Folders in Explorer"
            onClick={collapseAll}
          >
            <CollapseAllIcon />
          </button>
        </div>
      </div>

      {/* Un click pe spațiul gol deselectează, ca ținta să redevină rădăcina. */}
      {!readOnly && moveError && (
        <div className="tree-status is-error tree-move-error">
          <span role="alert">{moveError}</span>
          <button type="button" className="alert-action" onClick={() => setMoveError(null)}>
            Dismiss
          </button>
        </div>
      )}
      <div
        className={`explorer-body${dropTarget === ROOT_PATH ? ' is-drop-target' : ''}`}
        onDragOver={(e) => handleDragOver(e, null)}
        onDragLeave={(e) => {
          if (e.target === e.currentTarget && dropTarget === ROOT_PATH) setDropTarget(null)
        }}
        onDrop={(e) => handleDrop(e, null)}
        onClick={(e) => {
          if (e.target === e.currentTarget || e.target === treeRef.current) onSelect(null)
        }}
        onContextMenu={(e) => {
          if (e.target === e.currentTarget || e.target === treeRef.current) openMenu(e, null)
        }}
      >
        <ul ref={treeRef} aria-labelledby={titleId} className="tree" onKeyDown={handleTreeKeyDown}>
          {renderChildren(ROOT_PATH, 0)}
        </ul>
      </div>

      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}

      {!readOnly && pendingDelete && (
        <ConfirmDialog
          title={
            pendingDelete.type === 'directory' ? (
              <>Delete folder "{pendingDelete.name}" and everything in it?</>
            ) : (
              <>Delete file "{pendingDelete.name}"?</>
            )
          }
          message={
            <>
              {pendingDelete.path !== pendingDelete.name && (
                <p className="dialog-path">
                  <code>{pendingDelete.path}</code>
                </p>
              )}
              <p>This can't be undone.</p>
            </>
          }
          confirmLabel="Delete"
          busyLabel="Deleting…"
          busy={deleting}
          error={deleteError}
          onConfirm={() => void confirmDelete()}
          onCancel={cancelDelete}
        />
      )}
    </section>
  )
}