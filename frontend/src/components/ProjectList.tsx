import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../api/client'
import { projectsApi } from '../api/projects.api'
import type { ProjectsStatus } from '../hooks/useProjects'
import { PROJECT_NAME_MAX_LENGTH, findLanguage, type Project } from '../types/project'
import { ConfirmDialog } from './ConfirmDialog'
import { EnvironmentBadge } from './EnvironmentBadge'
import { PencilIcon, TrashIcon } from './icons'

interface ProjectListProps {
  projects: Project[]
  status: ProjectsStatus
  error: string | null
  recentId: string | null
  onRetry: () => void
  // Lista goală are un buton care duce la formularul de creare.
  onCreateClick: () => void
  onRenamed: (project: Project) => void
  onDeleted: (projectId: string) => void
}

const dateTimeFormat = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
})

function formatDateTime(iso: string) {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : dateTimeFormat.format(date)
}

const errorMessage = (err: unknown) =>
  err instanceof ApiError ? err.message : 'Could not reach the server.'

export function ProjectList({
  projects,
  status,
  error,
  recentId,
  onRetry,
  onCreateClick,
  onRenamed,
  onDeleted,
}: ProjectListProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null)
  // Cât se salvează o redenumire, celelalte butoane ale listei sunt blocate: altfel
  // formularul s-ar închide în timpul cererii și o eroare n-ar mai avea unde să apară.
  const [renameSaving, setRenameSaving] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<Project | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const cancelDelete = () => {
    setPendingDelete(null)
    setDeleteError(null)
  }

  const confirmDelete = async () => {
    if (!pendingDelete || deleting) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await projectsApi.remove(pendingDelete.id)
      onDeleted(pendingDelete.id)
      setPendingDelete(null)
    } catch (err) {
      // Proiectul a dispărut deja (ex. șters din alt tab): îl scoatem și din listă.
      if (err instanceof ApiError && err.status === 404) {
        onDeleted(pendingDelete.id)
        setPendingDelete(null)
      } else {
        setDeleteError(errorMessage(err))
      }
    } finally {
      setDeleting(false)
    }
  }

  return (
    <section className="card" aria-labelledby="projects-title">
      <div className="card-header">
        <h2 id="projects-title" className="card-title">
          My projects
        </h2>
        {projects.length > 0 && <span className="count-pill">{projects.length}</span>}
      </div>

      {status === 'error' && (
        <div className="alert err alert-row" role="alert">
          <span>Could not load your projects. {error}</span>
          <button type="button" className="alert-action" onClick={onRetry}>
            Try again
          </button>
        </div>
      )}

      {status === 'loading' && projects.length === 0 && (
        <div className="loading-state" role="status">
          <span className="spinner" aria-hidden="true" />
          Loading projects…
        </div>
      )}

      {status === 'ready' && projects.length === 0 && (
        <div className="empty-state">
          <p className="empty-title">You don't have any projects yet.</p>
          <p>Pick a name and a language and we'll set up the environment.</p>
          <button type="button" className="btn-primary empty-action" onClick={onCreateClick}>
            Create a project
          </button>
        </div>
      )}

      {projects.length > 0 && (
        <ul className="project-list">
          {projects.map((project) =>
            project.id === renamingId ? (
              <li key={project.id}>
                <RenameForm
                  project={project}
                  onSavingChange={setRenameSaving}
                  onDone={(renamed) => {
                    setRenameSaving(false)
                    // Doar dacă tot formularul acesta e deschis.
                    setRenamingId((id) => (id === project.id ? null : id))
                    if (renamed) onRenamed(renamed)
                  }}
                />
              </li>
            ) : (
              <li key={project.id} className="project-item">
                <ProjectRow project={project} isNew={project.id === recentId} />
                <div className="project-actions">
                  <button
                    type="button"
                    className="icon-action"
                    aria-label={`Rename project ${project.name}`}
                    title="Rename"
                    disabled={renameSaving}
                    onClick={() => setRenamingId(project.id)}
                  >
                    <PencilIcon />
                  </button>
                  <button
                    type="button"
                    className="icon-action is-danger"
                    aria-label={`Delete project ${project.name}`}
                    title="Delete"
                    disabled={renameSaving}
                    onClick={() => setPendingDelete(project)}
                  >
                    <TrashIcon />
                  </button>
                </div>
              </li>
            ),
          )}
        </ul>
      )}

      {pendingDelete && (
        <ConfirmDialog
          title={<>Delete project "{pendingDelete.name}"?</>}
          message={
            <p>
              All of its files and its environment are deleted too. This can't be undone.
            </p>
          }
          confirmLabel="Delete project"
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

function ProjectRow({ project, isNew }: { project: Project; isNew: boolean }) {
  const language = findLanguage(project.language)
  return (
    <Link
      to={`/projects/${encodeURIComponent(project.id)}`}
      className={`project-row${isNew ? ' is-new' : ''}`}
    >
      <div className="project-info">
        <span className="project-name">{project.name}</span>
        <span className="project-meta">
          Edited <time dateTime={project.updatedAt}>{formatDateTime(project.updatedAt)}</time>
        </span>
      </div>
      <span className="row-badges">
        {project.status !== undefined && <EnvironmentBadge status={project.status} />}
        <span className="lang-badge" data-language={project.language}>
          {language?.label ?? project.language}
        </span>
      </span>
    </Link>
  )
}

// Redenumire pe loc: Enter salvează, Esc renunță.
function RenameForm({
  project,
  onSavingChange,
  onDone,
}: {
  project: Project
  onSavingChange: (saving: boolean) => void
  onDone: (renamed: Project | null) => void
}) {
  const [name, setName] = useState(project.name)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const errorId = `rename-${project.id}-error`

  useEffect(() => {
    inputRef.current?.select()
  }, [])

  useEffect(() => {
    if (error) inputRef.current?.focus()
  }, [error])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (saving) return

    const trimmed = name.trim()
    if (!trimmed) {
      setError('Enter a project name.')
      return
    }
    if (trimmed === project.name) {
      onDone(null)
      return
    }

    setSaving(true)
    onSavingChange(true)
    setError(null)
    try {
      const { project: renamed } = await projectsApi.rename(project.id, trimmed)
      onDone(renamed)
    } catch (err) {
      setError(err instanceof ApiError ? (err.fields?.name ?? err.message) : errorMessage(err))
      setSaving(false)
      onSavingChange(false)
    }
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape' && !saving) {
      e.preventDefault()
      onDone(null)
    }
  }

  return (
    <form className="rename-form" onSubmit={handleSubmit} noValidate aria-busy={saving}>
      <label htmlFor={`rename-${project.id}`} className="sr-only">
        Numele nou pentru proiectul {project.name}
      </label>
      <div className="rename-row">
        <input
          ref={inputRef}
          id={`rename-${project.id}`}
          type="text"
          autoComplete="off"
          maxLength={PROJECT_NAME_MAX_LENGTH}
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            if (error) setError(null)
          }}
          onKeyDown={handleKeyDown}
          disabled={saving}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
        />
        <button type="submit" className="btn-primary rename-save" disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="btn-secondary" onClick={() => onDone(null)} disabled={saving}>
          Cancel
        </button>
      </div>
      {error && (
        <p id={errorId} className="field-error" role="alert">
          {error}
        </p>
      )}
    </form>
  )
}
