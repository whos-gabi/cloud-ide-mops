import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { filesApi } from '../api/files.api'
import { projectsApi } from '../api/projects.api'
import { AccountMenu } from '../components/AccountMenu'
import type { CursorPosition } from '../components/CodeEditor'
import { FileTree } from '../components/FileTree'
import { ArrowLeftIcon, CloseIcon, FileIcon, FilesIcon } from '../components/icons'
import { useAuth } from '../context/AuthContext'
import '../ide.css'
import { parentPath, type FileEntry } from '../types/file'
import { findLanguage, type Project } from '../types/project'

const CodeEditor = lazy(() =>
  import('../components/CodeEditor').then((m) => ({ default: m.CodeEditor })),
)

type SharedProject = Omit<Project, 'shareToken' | 'status'>

type SharedProjectState =
  | { status: 'loading' }
  | { status: 'ready'; project: SharedProject }
  | { status: 'not-found' }
  | { status: 'error'; message: string }

interface SharedOpenFile {
  id: string
  path: string
  name: string
  status: 'loading' | 'ready' | 'error'
  content: string
  error: string | null
}

interface SharedLocationState {
  autoCopy?: boolean
}

const dateTimeFormat = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
})

function formatDateTime(iso: string) {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : dateTimeFormat.format(date)
}

export function SharedProjectPage() {
  const { token = '' } = useParams<{ token: string }>()
  return <SharedProjectWorkspace key={token} token={token} />
}

function SharedProjectWorkspace({ token }: { token: string }) {
  const navigate = useNavigate()
  const location = useLocation()
  const locationState = (location.state as SharedLocationState | null) ?? null
  const { user, logout } = useAuth()
  const [state, setState] = useState<SharedProjectState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [loggingOut, setLoggingOut] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [selected, setSelected] = useState<FileEntry | null>(null)
  const [openFiles, setOpenFiles] = useState<SharedOpenFile[]>([])
  const [activePath, setActivePath] = useState<string | null>(null)
  const [cursor, setCursor] = useState<CursorPosition | null>(null)
  const [copying, setCopying] = useState(false)
  const [copyError, setCopyError] = useState<string | null>(null)
  const autoCopyTriggered = useRef(false)

  const loadFileContent = useCallback(
    async (filePath: string) => {
      if (!token) return
      setOpenFiles((prev) =>
        prev.map((f) => (f.path === filePath ? { ...f, status: 'loading', error: null } : f)),
      )

      try {
        const { content } = await filesApi.sharedRead(token, filePath)
        setOpenFiles((prev) =>
          prev.map((f) =>
            f.path === filePath ? { ...f, status: 'ready', content, error: null } : f,
          ),
        )
      } catch (err: unknown) {
        const message =
          err instanceof ApiError ? err.message : 'Could not load file content.'
        setOpenFiles((prev) =>
          prev.map((f) =>
            f.path === filePath ? { ...f, status: 'error', error: message } : f,
          ),
        )
      }
    },
    [token],
  )

  const openSharedFile = useCallback(
    (filePath: string, name: string) => {
      setActivePath(filePath)
      setOpenFiles((prev) => {
        const existing = prev.find((f) => f.path === filePath)
        if (existing) return prev
        return [
          ...prev,
          { id: filePath, path: filePath, name, status: 'loading', content: '', error: null },
        ]
      })
      void loadFileContent(filePath)
    },
    [loadFileContent],
  )

  const handleSelect = (
    next: FileEntry | null | ((current: FileEntry | null) => FileEntry | null),
  ) => {
    if (typeof next !== 'function' && next?.type === 'file') {
      openSharedFile(next.path, next.name)
    }
    setSelected(next)
  }

  const handleCloseTab = (filePath: string) => {
    setOpenFiles((prev) => {
      const idx = prev.findIndex((f) => f.path === filePath)
      if (idx === -1) return prev
      const next = prev.filter((f) => f.path !== filePath)
      if (activePath === filePath) {
        const fallback = next[idx] ?? next[idx - 1] ?? null
        setActivePath(fallback ? fallback.path : null)
      }
      return next
    })
  }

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

    if (!token) {
      setState({ status: 'not-found' })
      return
    }

    setState({ status: 'loading' })
    setOpenFiles([])
    setActivePath(null)
    setSelected(null)
    setCopyError(null)

    projectsApi.getShared(token).then(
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
  }, [token, reloadKey])

  const performCopy = useCallback(async () => {
    if (!token || copying) return
    setCopyError(null)
    setCopying(true)
    try {
      const { project: copied } = await projectsApi.copyShared(token)
      navigate(`/projects/${copied.id}`)
    } catch (err: unknown) {
      setCopyError(
        err instanceof ApiError ? err.message : 'Could not save a copy of this project.',
      )
    } finally {
      setCopying(false)
    }
  }, [copying, navigate, token])

  useEffect(() => {
    if (state.status === 'ready' && user && locationState?.autoCopy && !autoCopyTriggered.current) {
      autoCopyTriggered.current = true
      void performCopy()
    }
  }, [locationState?.autoCopy, performCopy, state.status, user])

  const handleLogout = async () => {
    setLoggingOut(true)
    try {
      await logout()
    } finally {
      setLoggingOut(false)
    }
  }

  const handleSaveCopyClick = () => {
    if (!user) {
      navigate('/login', { state: { from: location, autoCopy: true } })
      return
    }
    void performCopy()
  }

  if (state.status === 'loading') {
    return (
      <div className="layout layout-message">
        <main className="card">
          <div className="loading-state" role="status">
            <span className="spinner" aria-hidden="true" />
            Starting environment and loading shared project…
          </div>
        </main>
      </div>
    )
  }

  if (state.status === 'not-found') {
    return (
      <div className="layout layout-message">
        <main className="card">
          <h1 className="card-title">Link not available.</h1>
          <p className="card-subtitle" role="alert">
            This share link has been revoked or is no longer available.
          </p>
          <Link to={user ? '/dashboard' : '/login'} className="btn-primary btn-link">
            {user ? 'Back to my projects' : 'Sign in'}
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
            <span>Could not load shared project. {state.message}</span>
            <button
              type="button"
              className="alert-action"
              onClick={() => setReloadKey((k) => k + 1)}
            >
              Try again
            </button>
          </div>
          <Link to={user ? '/dashboard' : '/login'} className="back-link">
            <span aria-hidden="true">←</span> {user ? 'My projects' : 'Sign in'}
          </Link>
        </main>
      </div>
    )
  }

  const { project } = state
  const language = findLanguage(project.language)
  const activeFile = openFiles.find((f) => f.path === activePath) ?? null
  const activeReady = activeFile?.status === 'ready' ? activeFile : null
  const directory = activeFile ? parentPath(activeFile.path) : ''

  return (
    <div className="ide is-readonly">
      <header className="ide-titlebar">
        <Link
          to={user ? '/dashboard' : '/login'}
          className="ide-back"
          title={user ? 'Back to my projects' : 'Sign in'}
        >
          <ArrowLeftIcon />
          <span>{user ? 'Projects' : 'Sign in'}</span>
        </Link>
        <h1 className="ide-title" title={project.name}>
          <span className="ide-title-project">{project.name}</span>
          <span className="ide-title-app"> — Read-only shared view</span>
        </h1>
        <button
          type="button"
          className="btn-secondary"
          disabled={copying}
          onClick={handleSaveCopyClick}
          title={copying ? 'Saving copy…' : 'Save a copy'}
          aria-label={copying ? 'Saving copy…' : 'Save a copy'}
          style={{
            width: '26px',
            height: '26px',
            minWidth: '26px',
            padding: 0,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          {copying ? (
            <span className="spinner" aria-hidden="true" />
          ) : (
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
          )}
        </button>
        {user && (
          <AccountMenu
            email={user.email}
            busy={loggingOut}
            onLogout={() => void handleLogout()}
          />
        )}
      </header>

      {copyError && (
        <div className="alert err alert-row" role="alert">
          <span>{copyError}</span>
          <button type="button" className="alert-action" onClick={() => setCopyError(null)}>
            Dismiss
          </button>
        </div>
      )}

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
        </nav>

        <aside className="ide-sidebar" hidden={!sidebarOpen}>
          <div className="sidebar-title">Explorer</div>
          <FileTree
            projectId={project.id}
            projectName={project.name}
            selected={selected}
            onSelect={handleSelect}
            modifiedPaths={new Set()}
            onDeleted={() => {}}
            onMoved={() => {}}
            refreshSignal={0}
            readOnly
            listEntries={(path) => filesApi.sharedList(token, path)}
          />
        </aside>

        <main className="ide-editor">
          {openFiles.length > 0 ? (
            <article className="file-view" aria-label="Read-only file viewer">
              <div className="editor-tabbar">
                <div className="editor-tabs" role="tablist" aria-label="Open files">
                  {openFiles.map((file) => {
                    const isActive = file.path === activeFile?.path
                    return (
                      <div
                        key={file.id}
                        className={`editor-tab${isActive ? ' is-active' : ''}`}
                        onAuxClick={(e) => {
                          if (e.button === 1) handleCloseTab(file.path)
                        }}
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          className="editor-tab-label"
                          title={file.path}
                          onClick={() => {
                            setActivePath(file.path)
                            setSelected({ name: file.name, path: file.path, type: 'file' })
                          }}
                        >
                          <FileIcon className="editor-tab-icon" />
                          {file.name}
                        </button>
                        <button
                          type="button"
                          className="editor-tab-close"
                          aria-label={`Close ${file.name}`}
                          title="Close"
                          onClick={() => handleCloseTab(file.path)}
                        >
                          <CloseIcon className="editor-tab-x" />
                        </button>
                      </div>
                    )
                  })}
                </div>
              </div>

              {activeFile && (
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
                      {activeFile.name}
                    </span>
                  </nav>

                  {activeFile.status === 'loading' && (
                    <div className="workspace-placeholder" role="status">
                      <span className="spinner" aria-hidden="true" />
                      Opening file…
                    </div>
                  )}

                  {activeFile.status === 'error' && (
                    <div className="alert err alert-row" role="alert">
                      <span>Could not open the file. {activeFile.error}</span>
                      <button
                        type="button"
                        className="alert-action"
                        onClick={() => void loadFileContent(activeFile.path)}
                      >
                        Try again
                      </button>
                    </div>
                  )}
                </>
              )}

              {activeReady && (
                <div className="editor-frame">
                  <Suspense
                    fallback={
                      <div className="loading-state" role="status">
                        <span className="spinner" aria-hidden="true" />
                        Loading editor…
                      </div>
                    }
                  >
                    <CodeEditor
                      projectId={project.id}
                      docId={activeReady.id}
                      path={activeReady.path}
                      initialContent={activeReady.content}
                      openDocIds={openFiles.map((f) => f.id)}
                      onChange={() => {}}
                      onSave={() => {}}
                      onCursorChange={setCursor}
                      readOnly
                    />
                  </Suspense>
                </div>
              )}
            </article>
          ) : (
            <div className="editor-welcome">
              <FilesIcon className="editor-welcome-icon" />
              <p className="editor-welcome-title">
                Select a file from the explorer to inspect its code in read-only mode.
              </p>
              <p className="project-meta">
                Last updated{' '}
                <time dateTime={project.updatedAt}>{formatDateTime(project.updatedAt)}</time>
              </p>
            </div>
          )}
        </main>
      </div>

      <footer className="ide-statusbar">
        <span className="statusbar-item">Read-only</span>
        <span className="statusbar-spacer" />
        {activeReady && cursor && (
          <span className="statusbar-item">
            Ln {cursor.line}, Col {cursor.column}
          </span>
        )}
        <span className="statusbar-item">{language?.label ?? project.language}</span>
      </footer>
    </div>
  )
}