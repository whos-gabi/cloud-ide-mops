import { Component, Suspense, lazy, useEffect, useState, type ReactNode } from 'react'
import { Link, useBlocker, useParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { projectsApi } from '../api/projects.api'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { EnvironmentBar } from '../components/EnvironmentBar'
import { FileTree } from '../components/FileTree'
import { FileIcon } from '../components/icons'
import { useAuth } from '../context/AuthContext'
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

export function ProjectPage() {
  const { projectId = '' } = useParams()
  // Alt proiect înseamnă altă stare: arborele, selecția și cererile pornesc de la zero.
  return <ProjectWorkspace key={projectId} projectId={projectId} />
}

function ProjectWorkspace({ projectId }: { projectId: string }) {
  const { logout } = useAuth()
  const [state, setState] = useState<ProjectState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [selected, setSelected] = useState<FileEntry | null>(null)
  const [loggingOut, setLoggingOut] = useState(false)
  const editor = useOpenFiles(projectId)
  // Fila cu modificări nesalvate pe care utilizatorul vrea s-o închidă.
  const [pendingClose, setPendingClose] = useState<OpenFile | null>(null)
  const [confirmLogout, setConfirmLogout] = useState(false)
  const unsaved = editor.dirtyPaths.size

  // Plecarea din pagină în aplicație („Proiectele mele”, Înapoi) cu fișiere
  // nesalvate cere confirmare; reîncărcarea și închiderea tabului le prinde
  // `beforeunload` din useOpenFiles.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => unsaved > 0 && currentLocation.pathname !== nextLocation.pathname,
  )
  const environment = useEnvironment(projectId)
  // Când mediul (re)devine pornit, arborele își reîncarcă fișierele.
  const [treeKey, setTreeKey] = useState(0)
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

  return (
    <div className="workspace-page">
      <header className="workspace-header">
        <Link to="/dashboard" className="back-link">
          <span aria-hidden="true">←</span> My projects
        </Link>
        <div className="workspace-title">
          <h1 className="workspace-name" title={project.name}>
            {project.name}
          </h1>
          <span className="lang-badge" data-language={project.language}>
            {language?.label ?? project.language}
          </span>
        </div>
        <button
          type="button"
          className="btn-danger btn-compact"
          onClick={handleLogout}
          disabled={loggingOut}
        >
          {loggingOut ? 'Logging out…' : 'Log out'}
        </button>
      </header>

      <EnvironmentBar
        status={environment.status}
        error={environment.error}
        onRetry={environment.refresh}
        onStart={environment.start}
        onDelete={environment.remove}
      />

      <div className="workspace">
        <FileTree
          key={treeKey}
          projectId={project.id}
          selected={selected}
          onSelect={select}
          modifiedPaths={editor.dirtyPaths}
          onDeleted={(entry) => editor.closeDeleted(entry.path)}
        />
        <main className="workspace-main is-editor">
          {editor.files.length > 0 ? (
            <EditorPanel
              files={editor.files}
              active={editor.active}
              onActivate={activateTab}
              onClose={requestClose}
              onChange={editor.edit}
              onSave={(path) => void editor.save(path)}
              onRetry={editor.retry}
              onResolveConflict={editor.resolveConflict}
            />
          ) : (
            <EmptyEditor selected={selected} />
          )}
        </main>
      </div>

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

function EmptyEditor({ selected }: { selected: FileEntry | null }) {
  return (
    <div className="workspace-placeholder">
      <p className="empty-title">
        Select a file <span className="only-wide">on the left</span>
        <span className="only-narrow">above</span> to open it in the editor.
      </p>
      <p>
        {selected ? (
          <>
            New files and folders will be created in <code>{selected.path}/</code>.
          </>
        ) : (
          'Or create one with "New file".'
        )}
      </p>
    </div>
  )
}

interface EditorPanelProps {
  files: OpenFile[]
  active: OpenFile | null
  onActivate: (file: OpenFile) => void
  onClose: (file: OpenFile) => void
  onChange: (path: string, content: string) => void
  onSave: (path: string) => void
  onRetry: (path: string) => void
  onResolveConflict: (path: string, keepMine: boolean) => void
}

// US07: filele fișierelor deschise și editorul celui activ.
function EditorPanel({
  files,
  active,
  onActivate,
  onClose,
  onChange,
  onSave,
  onRetry,
  onResolveConflict,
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
  const dirty = active ? isDirty(active) : false

  return (
    <article className="file-view" aria-label="Editor">
      <div className="editor-tabs" role="tablist" aria-label="Open files">
        {files.map((file) => {
          const isActive = file.path === active?.path
          const modified = isDirty(file)
          return (
            <div key={file.id} className={`editor-tab${isActive ? ' is-active' : ''}`}>
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                className="editor-tab-label"
                title={file.path}
                onClick={() => onActivate(file)}
              >
                {file.name}
                {modified && (
                  <span className="modified-dot" title="Unsaved changes">
                    <span className="sr-only">(unsaved)</span>
                  </span>
                )}
              </button>
              <button
                type="button"
                className="editor-tab-close"
                aria-label={`Close ${file.name}`}
                title="Close"
                onClick={() => onClose(file)}
              >
                ×
              </button>
            </div>
          )
        })}
      </div>

      {active && (
        <>
          <header className="file-view-header">
            <FileIcon />
            <h2 className="file-view-path">
              {directory && <span className="file-view-dir">{directory}/</span>}
              {active.name}
            </h2>
            <span className={`save-state${dirty ? ' is-dirty' : ''}`} role="status">
              {active.saving ? 'Saving…' : dirty ? 'Unsaved changes' : active.status === 'ready' ? 'Saved' : ''}
            </span>
            <button
              type="button"
              className="btn-primary btn-save"
              onClick={() => onSave(active.path)}
              disabled={!dirty || active.saving}
              title="Save (Ctrl+S / ⌘S)"
            >
              Save
            </button>
          </header>

          {active.restored && dirty && (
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
                docId={String(shown.id)}
                path={shown.path}
                initialContent={shown.content}
                openDocIds={openDocIds}
                onChange={onChange}
                onSave={onSave}
              />
            </Suspense>
          </EditorErrorBoundary>
        </div>
      )}
    </article>
  )
}
