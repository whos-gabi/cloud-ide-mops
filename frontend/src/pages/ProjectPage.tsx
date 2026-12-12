import {
  Component,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Link, useBlocker, useParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { projectsApi } from '../api/projects.api'
import { AccountMenu } from '../components/AccountMenu'
import type { CursorPosition } from '../components/CodeEditor'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { EnvironmentNotice, EnvironmentStatusItem } from '../components/EnvironmentControl'
import { FileTree } from '../components/FileTree'
import { TerminalPanel, type TerminalRunRequest } from '../components/TerminalPanel'
import { ArrowLeftIcon, CloseIcon, FileIcon, FilesIcon, PlayIcon, TerminalIcon } from '../components/icons'
import { useAuth } from '../context/AuthContext'
import '../ide.css'
import { useEnvironment } from '../hooks/useEnvironment'
import { isDirty, useOpenFiles, type OpenFile } from '../hooks/useOpenFiles'
import { parentPath, type FileEntry } from '../types/file'
import { findLanguage, type Project } from '../types/project'

// CodeMirror e mare: se încarcă doar când se deschide primul fișier.
const CodeEditor = lazy(() => import('../components/CodeEditor').then((m) => ({ default: m.CodeEditor })))

type ProjectState =
  | { status: 'loading' }
  | { status: 'ready'; project: Project }
  | { status: 'not-found' }
  | { status: 'error'; message: string }

function buildRunCommand(language: Project['language'], path: string, runId: number) {
  const file = shellQuote(`/workspace/${path}`)
  switch (language) {
    case 'python':
      return `python3 ${file}`
    case 'javascript':
      return `node ${file}`
    case 'java':
      return `java ${file}`
    case 'cpp': {
      const compileAndRun = `g++ -std=c++17 ${file} -o "$tmp_dir/program" && "$tmp_dir/program"`
      return `tmp_dir=$(mktemp -d /tmp/cloud-ide-cpp-${runId}.XXXXXX) || exit 1; ${compileAndRun}; result=$?; rm -rf "$tmp_dir"; exit "$result"`
    }
  }
}

function shellQuote(value: string) {
  return "'" + value.replace(/'/g, "'\\''") + "'"
}

export function ProjectPage() {
  const { projectId = '' } = useParams()
  // Alt proiect înseamnă altă stare: arborele, selecția și cererile pornesc de la zero.
  return <ProjectWorkspace key={projectId} projectId={projectId} />
}

function ProjectWorkspace({ projectId }: { projectId: string }) {
  const { user, logout } = useAuth()
  const [state, setState] = useState<ProjectState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [selected, setSelected] = useState<FileEntry | null>(null)
  const [loggingOut, setLoggingOut] = useState(false)
  const editor = useOpenFiles(projectId)
  // Fila cu modificări nesalvate pe care utilizatorul vrea s-o închidă.
  const [pendingClose, setPendingClose] = useState<OpenFile | null>(null)
  const [confirmLogout, setConfirmLogout] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [terminalOpen, setTerminalOpen] = useState(false)
  const [terminalRunRequest, setTerminalRunRequest] = useState<TerminalRunRequest | null>(null)
  const [runError, setRunError] = useState<string | null>(null)
  const [runInProgress, setRunInProgress] = useState(false)
  const nextRunId = useRef(0)
  const [cursor, setCursor] = useState<CursorPosition | null>(null)
  const unsaved = editor.dirtyPaths.size

  const acknowledgeRunRequest = useCallback((id: number) => {
    setTerminalRunRequest((current) => (current?.id === id ? null : current))
  }, [])

  // Plecarea din pagină în aplicație („Proiectele mele”, Înapoi) cu fișiere
  // nesalvate cere confirmare; reîncărcarea și închiderea tabului le prinde
  // `beforeunload` din useOpenFiles.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => unsaved > 0 && currentLocation.pathname !== nextLocation.pathname,
  )
  const environment = useEnvironment(projectId)
  // Când mediul (re)devine pornit, arborele își reîncarcă fișierele.
  const [treeKey, setTreeKey] = useState(0)
  // Bumped after terminal commands, so the explorer shows what they changed.
  const [treeRefresh, setTreeRefresh] = useState(0)
  const refreshTree = useCallback(() => setTreeRefresh((n) => n + 1), [])
  const [lastEnvStatus, setLastEnvStatus] = useState(environment.status)
  if (environment.status !== lastEnvStatus) {
    setLastEnvStatus(environment.status)
    if (environment.status === 'running' && lastEnvStatus !== null) setTreeKey((key) => key + 1)
  }

  // Un fișier ales în arbore se deschide în editor; un director doar se selectează.
  // Arborele trimite o funcție doar după ștergeri, care nu deschid nimic.
  const select = (next: FileEntry | null | ((current: FileEntry | null) => FileEntry | null)) => {
    if (typeof next !== 'function' && next?.type === 'file') editor.open(next.path, next.name)
    setSelected(next)
  }

  const activateTab = (file: OpenFile) => {
    editor.setActivePath(file.path)
    setSelected({ name: file.name, path: file.path, type: 'file' })
  }

  const requestClose = (file: OpenFile) => {
    if (isDirty(file)) setPendingClose(file)
    else editor.closeFile(file.path)
  }

  // Ctrl+B / Cmd+B shows or hides the explorer, as in VS Code.
  useEffect(() => {
    const toggle = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') {
        e.preventDefault()
        setSidebarOpen((open) => !open)
      }
    }
    window.addEventListener('keydown', toggle, true)
    return () => window.removeEventListener('keydown', toggle, true)
  }, [])

  useEffect(() => {
    let active = true

    projectsApi.get(projectId).then(
      ({ project }) => {
        if (active) setState({ status: 'ready', project })
      },
      (err: unknown) => {
        if (!active) return
        if (err instanceof ApiError && err.status === 404) {
          setState({ status: 'not-found' })
        } else {
          setState({
            status: 'error',
            message: err instanceof ApiError ? err.message : 'Could not reach the server.',
          })
        }
      },
    )

    return () => {
      active = false
    }
  }, [projectId, reloadKey])

  const retry = () => {
    setState({ status: 'loading' })
    setReloadKey((key) => key + 1)
  }

  const doLogout = async () => {
    setLoggingOut(true)
    try {
      await logout()
    } finally {
      setLoggingOut(false)
    }
  }

  const handleLogout = () => {
    if (unsaved > 0) setConfirmLogout(true)
    else void doLogout()
  }

  if (state.status === 'loading') {
    return (
      <div className="layout layout-message">
        <main className="card">
          <div className="loading-state" role="status">
            <span className="spinner" aria-hidden="true" />
            Loading project…
          </div>
        </main>
      </div>
    )
  }

  if (state.status === 'not-found') {
    return (
      <div className="layout layout-message">
        <main className="card">
          <h1 className="card-title">Project not found.</h1>
          <p className="card-subtitle">It may have been deleted, or the link is wrong.</p>
          <Link to="/dashboard" className="btn-primary btn-link">
            Back to my projects
          </Link>
        </main>
      </div>
    )
  }

  if (state.status === 'error') {
    return (
      <div className="layout layout-message">
        <main className="card">
          <div className="alert err alert-row" role="alert">
            <span>Could not load the project. {state.message}</span>
            <button type="button" className="alert-action" onClick={retry}>
              Try again
            </button>
          </div>
          <Link to="/dashboard" className="back-link">
            <span aria-hidden="true">←</span> My projects
          </Link>
        </main>
      </div>
    )
  }

  const { project } = state
  const language = findLanguage(project.language)
  const active = editor.active
  const activeDirty = active ? isDirty(active) : false
  const runDisabled =
    !active ||
    active.status !== 'ready' ||
    active.saving ||
    environment.status !== 'running' ||
    runInProgress

  const runFile = async (file: OpenFile) => {
    if (runDisabled) return

    setRunError(null)
    setRunInProgress(true)
    try {
      if (isDirty(file) && !(await editor.save(file.path))) {
        setRunError(`Could not save ${file.name}. Resolve the save error, then try again.`)
        return
      }

      const id = ++nextRunId.current
      setTerminalOpen(true)
      setTerminalRunRequest({
        id,
        command: buildRunCommand(project.language, file.path, id),
      })
    } finally {
      setRunInProgress(false)
    }
  }

  return (
    <div className="ide">
      <header className="ide-titlebar">
        <Link to="/dashboard" className="ide-back" title="Back to my projects">
          <ArrowLeftIcon />
          <span>Projects</span>
        </Link>
        <h1 className="ide-title" title={project.name}>
          <span className="ide-title-project">{project.name}</span>
          <span className="ide-title-app"> — Cloud IDE</span>
        </h1>
        {user && <AccountMenu email={user.email} busy={loggingOut} onLogout={handleLogout} />}
      </header>

      <div className="ide-body">
        <nav className="activity-bar" aria-label="Views">
          <button
            type="button"
            className={`activity-item${sidebarOpen ? ' is-active' : ''}`}
            aria-pressed={sidebarOpen}
            title="Explorer (Ctrl+B)"
            aria-label="Explorer"
            onClick={() => setSidebarOpen((open) => !open)}
          >
            <FilesIcon />
          </button>
          <button
            type="button"
            className={`activity-item${terminalOpen ? ' is-active' : ''}`}
            aria-pressed={terminalOpen}
            title={
              terminalOpen
                ? 'Close terminal'
                : environment.status === 'running'
                  ? 'Open terminal'
                  : 'Start the environment to use the terminal'
            }
            aria-label="Terminal"
            disabled={environment.status !== 'running' && !terminalOpen}
            onClick={() => setTerminalOpen((open) => !open)}
          >
            <TerminalIcon />
          </button>
        </nav>

        <aside className="ide-sidebar" hidden={!sidebarOpen}>
          <div className="sidebar-title">Explorer</div>
          <FileTree
            key={treeKey}
            projectId={project.id}
            projectName={project.name}
            selected={selected}
            onSelect={select}
            modifiedPaths={editor.dirtyPaths}
            onDeleted={(entry) => editor.closeDeleted(entry.path)}
            refreshSignal={treeRefresh}
          />
        </aside>

        <main className="ide-editor">
          <EnvironmentNotice environment={environment} />
          {editor.files.length > 0 ? (
            <EditorPanel
              projectId={project.id}
              files={editor.files}
              active={active}
              onActivate={activateTab}
              onClose={requestClose}
              onChange={editor.edit}
              onSave={(path) => void editor.save(path)}
              onRetry={editor.retry}
              onResolveConflict={editor.resolveConflict}
              onCursorChange={setCursor}
              runDisabled={runDisabled}
              runError={runError}
              onRun={(file) => void runFile(file)}
            />
          ) : (
            <EmptyEditor />
          )}
          {terminalOpen && (
            <TerminalPanel
              projectId={project.id}
              runRequest={terminalRunRequest}
              onRunRequestHandled={acknowledgeRunRequest}
              onCommandSettled={refreshTree}
              onClose={() => {
                setTerminalOpen(false)
                setTerminalRunRequest(null)
              }}
            />
          )}
        </main>
      </div>

      <footer className="ide-statusbar">
        <EnvironmentStatusItem environment={environment} />
        <span className="statusbar-spacer" />
        {active?.status === 'ready' && (
          <>
            {cursor && (
              <span className="statusbar-item">
                Ln {cursor.line}, Col {cursor.column}
              </span>
            )}
            <span className={`statusbar-item${activeDirty ? ' is-dirty' : ''}`} role="status">
              {active.saving ? 'Saving…' : activeDirty ? 'Unsaved' : 'Saved'}
            </span>
          </>
        )}
        <span className="statusbar-item">{language?.label ?? project.language}</span>
      </footer>

      {pendingClose && (
        <ConfirmDialog
          title={<>Close "{pendingClose.name}" without saving?</>}
          message={<p>Your unsaved changes to this file will be lost.</p>}
          confirmLabel="Close without saving"
          busyLabel="Closing…"
          busy={false}
          error={null}
          onConfirm={() => {
            editor.closeFile(pendingClose.path)
            setPendingClose(null)
          }}
          onCancel={() => setPendingClose(null)}
        />
      )}

      {(blocker.state === 'blocked' || confirmLogout) && (
        <ConfirmDialog
          title={
            confirmLogout ? 'Log out without saving?' : 'Leave the project without saving?'
          }
          message={
            <p>
              {unsaved === 1 ? 'One file has' : `${unsaved} files have`} unsaved changes that will be
              lost.
            </p>
          }
          confirmLabel={confirmLogout ? 'Log out' : 'Leave without saving'}
          busyLabel="Logging out…"
          busy={loggingOut}
          error={null}
          onConfirm={() => {
            editor.discardDirty()
            if (confirmLogout) {
              setConfirmLogout(false)
              void doLogout()
            } else if (blocker.state === 'blocked') {
              blocker.proceed()
            }
          }}
          onCancel={() => {
            setConfirmLogout(false)
            if (blocker.state === 'blocked') blocker.reset()
          }}
        />
      )}
    </div>
  )
}

// Dacă bucata de cod a editorului nu se poate încărca (ex. după un deploy nou,
// fișierul vechi nu mai există pe server), arătăm un mesaj, nu o pagină goală.
// Modificările nesalvate sunt păstrate în tab, deci reîncărcarea nu le pierde.
class EditorErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="alert err alert-row" role="alert">
        <span>The editor failed to load. Reload the page.</span>
        <button type="button" className="alert-action" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    )
  }
}

function EmptyEditor() {
  const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+'
  return (
    <div className="editor-welcome">
      <FilesIcon className="editor-welcome-icon" />
      <p className="editor-welcome-title">Open a file from the explorer to start editing.</p>
      <dl className="editor-welcome-keys">
        <dt>Save</dt>
        <dd>
          <kbd>{mod}S</kbd>
        </dd>
        <dt>Show/hide explorer</dt>
        <dd>
          <kbd>{mod}B</kbd>
        </dd>
        <dt>Command palette (in the editor)</dt>
        <dd>
          <kbd>F1</kbd>
        </dd>
        <dt>Suggest code with AI</dt>
        <dd>
          <kbd>{mod}I</kbd>
        </dd>
        <dt>New file or folder</dt>
        <dd>Right-click in the explorer</dd>
      </dl>
    </div>
  )
}

interface EditorPanelProps {
  projectId: string
  files: OpenFile[]
  active: OpenFile | null
  onActivate: (file: OpenFile) => void
  onClose: (file: OpenFile) => void
  onChange: (path: string, content: string) => void
  onSave: (path: string) => void
  onRetry: (path: string) => void
  onResolveConflict: (path: string, keepMine: boolean) => void
  onCursorChange: (position: CursorPosition) => void
  runDisabled: boolean
  runError: string | null
  onRun: (file: OpenFile) => void
}

// US07: filele fișierelor deschise și editorul celui activ.
function EditorPanel({
  projectId,
  files,
  active,
  onActivate,
  onClose,
  onChange,
  onSave,
  onRetry,
  onResolveConflict,
  onCursorChange,
  runDisabled,
  runError,
  onRun,
}: EditorPanelProps) {
  const openDocIds = files.map((file) => String(file.id))
  // Editorul rămâne montat cât timp e vreun fișier gata, ca fiecare să-și păstreze
  // istoricul: cât se încarcă fila activă, arată (ascuns) ultimul fișier gata.
  const [lastReadyId, setLastReadyId] = useState<number | null>(null)
  const activeReady = active?.status === 'ready' ? active : null
  // Starea se ajustează la randare (nu într-un efect), cum recomandă React.
  if (activeReady && activeReady.id !== lastReadyId) setLastReadyId(activeReady.id)
  const ready = files.filter((file) => file.status === 'ready')
  const shown = activeReady ?? ready.find((file) => file.id === lastReadyId) ?? ready[0] ?? null
  const directory = active ? parentPath(active.path) : ''

  return (
    <article className="file-view" aria-label="Editor">
      <div className="editor-tabbar">
        <div className="editor-tabs" role="tablist" aria-label="Open files">
          {files.map((file) => {
            const isActive = file.path === active?.path
            const modified = isDirty(file)
            return (
              <div
                key={file.id}
                className={`editor-tab${isActive ? ' is-active' : ''}${modified ? ' is-dirty' : ''}`}
                // Middle click closes a tab, as in VS Code.
                onAuxClick={(e) => {
                  if (e.button === 1) onClose(file)
                }}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className="editor-tab-label"
                  title={file.path}
                  onClick={() => onActivate(file)}
                >
                  <FileIcon className="editor-tab-icon" />
                  {file.name}
                  {modified && <span className="sr-only">(unsaved)</span>}
                </button>
                <button
                  type="button"
                  className="editor-tab-close"
                  aria-label={`Close ${file.name}`}
                  title={modified ? 'Unsaved changes. Close' : 'Close'}
                  onClick={() => onClose(file)}
                >
                  <span className="editor-tab-dot" aria-hidden="true" />
                  <CloseIcon className="editor-tab-x" />
                </button>
              </div>
            )
          })}
        </div>
        <button
          type="button"
          className="editor-run-button"
          disabled={runDisabled}
          title={runDisabled ? 'Open a file in a running environment to run it' : 'Run current file'}
          onClick={() => active && onRun(active)}
        >
          <PlayIcon />
          Run
        </button>
      </div>
      {runError && (
        <div className="alert err alert-row" role="alert">
          <span>{runError}</span>
        </div>
      )}

      {active && (
        <>
          <nav className="breadcrumbs" aria-label="File path">
            {directory &&
              directory.split('/').map((part, i) => (
                <span key={i} className="breadcrumb">
                  {part}
                  <span className="breadcrumb-sep" aria-hidden="true">
                    ›
                  </span>
                </span>
              ))}
            <span className="breadcrumb is-current">
              <FileIcon className="breadcrumb-icon" />
              {active.name}
            </span>
          </nav>

          {active.restored && isDirty(active) && (
            <div className="alert ok" role="status">
              We restored unsaved changes from this tab. Save them, or close the tab to discard them.
            </div>
          )}

          {active.saveError && (
            <div className="alert err" role="alert">
              Could not save the file. {active.saveError}
            </div>
          )}

          {active.status === 'loading' && (
            <div className="workspace-placeholder" role="status">
              <span className="spinner" aria-hidden="true" />
              Opening file…
            </div>
          )}

          {active.status === 'conflict' && (
            <div className="alert err conflict-alert" role="alert">
              <p>
                You have restored unsaved changes for this file, but the file changed on the server in
                the meantime. Which version do you keep?
              </p>
              <div className="conflict-actions">
                <button type="button" className="btn-secondary" onClick={() => onResolveConflict(active.path, false)}>
                  Server version
                </button>
                <button type="button" className="btn-secondary" onClick={() => onResolveConflict(active.path, true)}>
                  My changes
                </button>
              </div>
            </div>
          )}

          {active.status === 'error' && (
            <div className="alert err alert-row" role="alert">
              <span>Could not open the file. {active.error}</span>
              <button type="button" className="alert-action" onClick={() => onRetry(active.path)}>
                Try again
              </button>
            </div>
          )}
        </>
      )}

      {shown && (
        <div className="editor-frame" hidden={shown.id !== active?.id}>
          <EditorErrorBoundary>
            <Suspense
              fallback={
                <div className="loading-state" role="status">
                  <span className="spinner" aria-hidden="true" />
                  Loading editor…
                </div>
              }
            >
              <CodeEditor
                projectId={projectId}
                docId={String(shown.id)}
                path={shown.path}
                initialContent={shown.content}
                openDocIds={openDocIds}
                onChange={onChange}
                onSave={onSave}
                onCursorChange={onCursorChange}
              />
            </Suspense>
          </EditorErrorBoundary>
        </div>
      )}
    </article>
  )
}
