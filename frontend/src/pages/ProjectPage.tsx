import { Suspense, lazy, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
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
            message: err instanceof ApiError ? err.message : 'Nu s-a putut contacta serverul.',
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

  const handleLogout = async () => {
    setLoggingOut(true)
    try {
      await logout()
    } finally {
      setLoggingOut(false)
    }
  }

  if (state.status === 'loading') {
    return (
      <div className="layout layout-message">
        <main className="card">
          <div className="loading-state" role="status">
            <span className="spinner" aria-hidden="true" />
            Se încarcă proiectul…
          </div>
        </main>
      </div>
    )
  }

  if (state.status === 'not-found') {
    return (
      <div className="layout layout-message">
        <main className="card">
          <h1 className="card-title">Proiectul nu există.</h1>
          <p className="card-subtitle">Poate a fost șters sau linkul nu este corect.</p>
          <Link to="/dashboard" className="btn-primary btn-link">
            Înapoi la proiectele mele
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
            <span>Nu am putut încărca proiectul. {state.message}</span>
            <button type="button" className="alert-action" onClick={retry}>
              Încearcă din nou
            </button>
          </div>
          <Link to="/dashboard" className="back-link">
            <span aria-hidden="true">←</span> Proiectele mele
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
          <span aria-hidden="true">←</span> Proiectele mele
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
          {loggingOut ? 'Se deconectează...' : 'Deconectare'}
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
              onRetry={editor.reload}
            />
          ) : (
            <EmptyEditor selected={selected} />
          )}
        </main>
      </div>

      {pendingClose && (
        <ConfirmDialog
          title={<>Închizi „{pendingClose.name}” fără să salvezi?</>}
          message={<p>Modificările nesalvate din acest fișier se pierd.</p>}
          confirmLabel="Închide fără salvare"
          busyLabel="Se închide…"
          busy={false}
          error={null}
          onConfirm={() => {
            editor.closeFile(pendingClose.path)
            setPendingClose(null)
          }}
          onCancel={() => setPendingClose(null)}
        />
      )}
    </div>
  )
}

function EmptyEditor({ selected }: { selected: FileEntry | null }) {
  return (
    <div className="workspace-placeholder">
      <p className="empty-title">
        Selectează un fișier <span className="only-wide">din stânga</span>
        <span className="only-narrow">de mai sus</span> ca să-l deschizi în editor.
      </p>
      <p>
        {selected ? (
          <>
            Fișierele și directoarele noi se vor crea în <code>{selected.path}/</code>.
          </>
        ) : (
          'Sau creează unul cu „Fișier nou”.'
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
}

// US07: filele fișierelor deschise și editorul celui activ.
function EditorPanel({ files, active, onActivate, onClose, onChange, onSave, onRetry }: EditorPanelProps) {
  const openPaths = files.map((file) => file.path)
  // Editorul rămâne montat cât timp e vreun fișier gata, ca fiecare să-și păstreze
  // istoricul: cât se încarcă fila activă, arată (ascuns) ultimul fișier gata.
  const [lastReadyPath, setLastReadyPath] = useState<string | null>(null)
  const activeReady = active?.status === 'ready' ? active : null
  // Starea se ajustează la randare (nu într-un efect), cum recomandă React.
  if (activeReady && activeReady.path !== lastReadyPath) setLastReadyPath(activeReady.path)
  const ready = files.filter((file) => file.status === 'ready')
  const shown = activeReady ?? ready.find((file) => file.path === lastReadyPath) ?? ready[0] ?? null
  const directory = active ? parentPath(active.path) : ''
  const dirty = active ? isDirty(active) : false

  return (
    <article className="file-view" aria-label="Editor">
      <div className="editor-tabs" role="tablist" aria-label="Fișiere deschise">
        {files.map((file) => {
          const isActive = file.path === active?.path
          const modified = isDirty(file)
          return (
            <div key={file.path} className={`editor-tab${isActive ? ' is-active' : ''}`}>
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
                  <span className="modified-dot" title="Modificări nesalvate">
                    <span className="sr-only">(nesalvat)</span>
                  </span>
                )}
              </button>
              <button
                type="button"
                className="editor-tab-close"
                aria-label={`Închide ${file.name}`}
                title="Închide"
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
              {active.saving ? 'Se salvează…' : dirty ? 'Modificări nesalvate' : active.status === 'ready' ? 'Salvat' : ''}
            </span>
            <button
              type="button"
              className="btn-primary btn-save"
              onClick={() => onSave(active.path)}
              disabled={!dirty || active.saving}
              title="Salvează (Ctrl+S / ⌘S)"
            >
              Salvează
            </button>
          </header>

          {active.saveError && (
            <div className="alert err" role="alert">
              Nu am putut salva fișierul. {active.saveError}
            </div>
          )}

          {active.status === 'loading' && (
            <div className="workspace-placeholder" role="status">
              <span className="spinner" aria-hidden="true" />
              Se deschide fișierul…
            </div>
          )}

          {active.status === 'error' && (
            <div className="alert err alert-row" role="alert">
              <span>Nu am putut deschide fișierul. {active.error}</span>
              <button type="button" className="alert-action" onClick={() => onRetry(active.path)}>
                Încearcă din nou
              </button>
            </div>
          )}
        </>
      )}

      {shown && (
        <div className="editor-frame" hidden={shown.path !== active?.path}>
          <Suspense
            fallback={
              <div className="loading-state" role="status">
                <span className="spinner" aria-hidden="true" />
                Se încarcă editorul…
              </div>
            }
          >
            <CodeEditor
              path={shown.path}
              initialContent={shown.saved}
              openPaths={openPaths}
              onChange={onChange}
              onSave={onSave}
            />
          </Suspense>
        </div>
      )}
    </article>
  )
}
