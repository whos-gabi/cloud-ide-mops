import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../api/client'
import { projectsApi } from '../api/projects.api'
import type { ProjectsStatus } from '../hooks/useProjects'
import { PROJECT_NAME_MAX_LENGTH, findLanguage, type Project } from '../types/project'
import { ConfirmDialog } from './ConfirmDialog'
import { EnvironmentBadge } from './EnvironmentBadge'
import { LinkIcon, PencilIcon, TrashIcon } from './icons'

interface ProjectListProps {
  projects: Project[]
  status: ProjectsStatus
  error: string | null
  recentId: string | null
  onRetry: () => void
  // Lista goală are un buton care duce la formularul de creare.
  onCreateClick: () => void
  onRenamed: (project: Project) => void
  onShared: (project: Project) => void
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

function buildShareUrl(shareToken: string): string {
  return `${window.location.origin}/share/${encodeURIComponent(shareToken)}`
}

async function copyToClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return
  }

  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  textarea.select()
  document.execCommand('copy')
  document.body.removeChild(textarea)
}

export function ProjectList({
  projects,
  status,
  error,
  recentId,
  onRetry,
  onCreateClick,
  onRenamed,
  onShared,
  onDeleted,
}: ProjectListProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null)
  // Cât se salvează o redenumire, celelalte butoane ale listei sunt blocate: altfel
  // formularul s-ar închide în timpul cererii și o eroare n-ar mai avea unde să apară.
  const [renameSaving, setRenameSaving] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<Project | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const [sharingId, setSharingId] = useState<string | null>(null)
  const [revokingId, setRevokingId] = useState<string | null>(null)
  // Linkul apare doar la cerere, sub un singur proiect odată.
  const [openShareId, setOpenShareId] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [shareError, setShareError] = useState<{ projectId: string; message: string } | null>(null)

  const markCopied = (projectId: string) => {
    setCopiedId(projectId)
    window.setTimeout(() => {
      setCopiedId((current) => (current === projectId ? null : current))
    }, 2500)
  }

  const isBusyRow = (projectId: string) =>
    renameSaving || sharingId === projectId || revokingId === projectId

  const handleCopyExistingLink = async (project: Project) => {
    if (!project.shareToken) return
    setShareError(null)
    try {
      await copyToClipboard(buildShareUrl(project.shareToken))
      markCopied(project.id)
    } catch {
      setShareError({
        projectId: project.id,
        message: 'Could not copy the share link to clipboard.',
      })
    }
  }

  const handleGenerateAndCopyShareLink = async (project: Project) => {
    if (openShareId === project.id) {
      setOpenShareId(null)
      return
    }
    // Are deja link: îl copiem pe același, altfel cei care îl au ar pierde accesul.
    if (project.shareToken) {
      setOpenShareId(project.id)
      return handleCopyExistingLink(project)
    }
    if (sharingId || revokingId || renameSaving) return
    setSharingId(project.id)
    setShareError(null)
    try {
      const { project: updated } = await projectsApi.share(project.id)
      onShared(updated)
      // Deschis înainte de copiere: dacă browserul refuză copierea, linkul e la vedere.
      setOpenShareId(project.id)
      if (updated.shareToken) {
        await copyToClipboard(buildShareUrl(updated.shareToken))
        markCopied(project.id)
      }
    } catch (err) {
      setShareError({ projectId: project.id, message: errorMessage(err) })
    } finally {
      setSharingId(null)
    }
  }

  const handleRevokeShareLink = async (project: Project) => {
    if (sharingId || revokingId || renameSaving) return
    setRevokingId(project.id)
    setShareError(null)
    try {
      const { project: updated } = await projectsApi.revokeShare(project.id)
      onShared(updated)
      // Închidem rândul: altfel primul click pe Share după revocare doar l-ar „închide”.
      setOpenShareId(null)
      setCopiedId((current) => (current === project.id ? null : current))
    } catch (err) {
      setShareError({ projectId: project.id, message: errorMessage(err) })
    } finally {
      setRevokingId(null)
    }
  }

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
      if (shareError?.projectId === pendingDelete.id) {
        setShareError(null)
      }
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
              <li key={project.id} className="project-entry">
                <div className="project-item">
                  <ProjectRow project={project} isNew={project.id === recentId} />
                  <div className="project-actions">
                    <button
                      type="button"
                      className={`icon-action${project.shareToken ? ' is-shared' : ''}`}
                      aria-label={`Share project ${project.name}`}
                      aria-expanded={openShareId === project.id}
                      title={
                        copiedId === project.id
                          ? 'Link copied'
                          : openShareId === project.id
                            ? 'Hide share link'
                            : project.shareToken
                              ? 'Show and copy share link'
                              : 'Generate and copy share link'
                      }
                      disabled={isBusyRow(project.id)}
                      onClick={() => void handleGenerateAndCopyShareLink(project)}
                    >
                      <LinkIcon />
                    </button>
                    <button
                      type="button"
                      className="icon-action"
                      aria-label={`Rename project ${project.name}`}
                      title="Rename"
                      disabled={isBusyRow(project.id)}
                      onClick={() => setRenamingId(project.id)}
                    >
                      <PencilIcon />
                    </button>
                    <button
                      type="button"
                      className="icon-action is-danger"
                      aria-label={`Delete project ${project.name}`}
                      title="Delete"
                      disabled={isBusyRow(project.id)}
                      onClick={() => setPendingDelete(project)}
                    >
                      <TrashIcon />
                    </button>
                  </div>
                </div>

                {project.shareToken && openShareId === project.id && (
                  <div className="share-link-row">
                    <input
                      type="text"
                      readOnly
                      value={buildShareUrl(project.shareToken)}
                      aria-label={`Share link for ${project.name}`}
                      onFocus={(e) => e.currentTarget.select()}
                    />
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={isBusyRow(project.id)}
                      onClick={() => void handleCopyExistingLink(project)}
                    >
                      {copiedId === project.id ? 'Copied' : 'Copy'}
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      disabled={isBusyRow(project.id)}
                      onClick={() => void handleRevokeShareLink(project)}
                    >
                      {revokingId === project.id ? 'Revoking…' : 'Revoke'}
                    </button>
                  </div>
                )}

                {shareError?.projectId === project.id && (
                  <p className="field-error" role="alert">
                    {shareError.message}
                  </p>
                )}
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