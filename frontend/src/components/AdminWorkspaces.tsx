import { useState } from 'react'
import { useLocation, useOutletContext, useSearchParams } from 'react-router-dom'
import { adminApi } from '../api/admin.api'
import { ApiError } from '../api/client'
import { useAdminWorkspaces } from '../hooks/useAdmin'
import type { AdminUserOutletContext, AdminWorkspace } from '../types/admin'
import { findLanguage, PROJECT_NAME_MAX_LENGTH } from '../types/project'
import { formatDateTime } from '../utils/format'
import { buildShareUrl } from '../utils/share'
import { ConfirmDialog } from './ConfirmDialog'
import { EnvironmentBadge } from './EnvironmentBadge'
import { SearchInput } from './SearchInput'

// "environment": US16, the files stay. "project": US06, everything goes. "share": US20, only the link goes.
type PendingAction = { workspace: AdminWorkspace; action: 'environment' | 'project' | 'share' }

/** /admin/users/:userId/workspaces: the user's projects and their environments. */
export function AdminWorkspaces() {
  const { user, refreshUser } = useOutletContext<AdminUserOutletContext>()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const search = params.get('q') ?? ''
  const { data: workspaces, status, error, reload, setData } = useAdminWorkspaces(user.id, search)
  const [pending, setPending] = useState<PendingAction | null>(null)
  const [working, setWorking] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  // Keeps the state, so "All users" still goes back to the list as it was.
  const changeSearch = (value: string) => {
    if (value !== search) setParams(value ? { q: value } : {}, { replace: true, state: location.state })
  }

  const closeDialog = () => {
    setPending(null)
    setActionError(null)
  }

  const removeFromList = (projectId: string) => {
    setData((list) => list?.filter((w) => w.id !== projectId) ?? list)
    refreshUser()
  }

  const confirm = async () => {
    if (!pending || working) return
    const { workspace, action } = pending
    setWorking(true)
    setActionError(null)
    try {
      if (action === 'project') {
        await adminApi.deleteProject(user.id, workspace.id)
        removeFromList(workspace.id)
      } else if (action === 'share') {
        await adminApi.revokeShareLink(user.id, workspace.id)
        setData((list) => list?.map((w) => (w.id === workspace.id ? { ...w, shareToken: null } : w)) ?? list)
      } else {
        await adminApi.deleteEnvironment(user.id, workspace.id)
        setData((list) => list?.map((w) => (w.id === workspace.id ? { ...w, status: 'deleted' as const } : w)) ?? list)
      }
      closeDialog()
    } catch (err) {
      // The project is already gone (deleted meanwhile).
      if (err instanceof ApiError && err.status === 404) {
        removeFromList(workspace.id)
        closeDialog()
      } else {
        setActionError(err instanceof ApiError ? err.message : 'Could not reach the server.')
      }
    } finally {
      setWorking(false)
    }
  }

  return (
    <section className="card" aria-labelledby="admin-workspaces-title">
      <div className="card-header">
        <div>
          <h2 id="admin-workspaces-title" className="card-title">
            Workspaces
          </h2>
          <p className="card-subtitle">Each project has an environment, the pod its code runs in.</p>
        </div>
        {workspaces && <span className="count-pill">{workspaces.length}</span>}
      </div>

      <SearchInput
        label="Search workspaces by project name"
        placeholder="Search by project name…"
        initialValue={search}
        maxLength={PROJECT_NAME_MAX_LENGTH}
        onSearch={changeSearch}
      />

      {status === 'error' && (
        <div className="alert err alert-row" role="alert">
          <span>Could not load the workspaces. {error}</span>
          <button type="button" className="alert-action" onClick={reload}>
            Try again
          </button>
        </div>
      )}

      {status === 'loading' && !workspaces && (
        <div className="loading-state" role="status">
          <span className="spinner" aria-hidden="true" />
          Loading workspaces…
        </div>
      )}

      {workspaces && workspaces.length === 0 && (
        <div className="empty-state">
          <p className="empty-title">
            {search ? `No projects match “${search}”.` : 'This user has no projects.'}
          </p>
        </div>
      )}

      {workspaces && workspaces.length > 0 && (
        <ul className="project-list" aria-busy={status === 'loading'}>
          {workspaces.map((workspace) => (
            <li key={workspace.id} className="project-item admin-item">
              <div className="project-row">
                <span className="project-info">
                  <span className="project-name">{workspace.name}</span>
                  <span className="project-meta">
                    Updated <time dateTime={workspace.updatedAt}>{formatDateTime(workspace.updatedAt)}</time>
                  </span>
                </span>
                <span className="row-badges">
                  <EnvironmentBadge status={workspace.status} />
                  <span className="lang-badge" data-language={workspace.language}>
                    {findLanguage(workspace.language)?.label ?? workspace.language}
                  </span>
                </span>
              </div>
              {/* The same three buttons on every row, so all rows have the same height. */}
              <div className="admin-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={!workspace.shareToken}
                  title={workspace.shareToken ? 'See or revoke the share link' : 'The project has no share link.'}
                  onClick={() => setPending({ workspace, action: 'share' })}
                >
                  {workspace.shareToken ? 'Share link' : 'Not shared'}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={workspace.status === 'deleted'}
                  title={workspace.status === 'deleted' ? 'The environment is already deleted.' : undefined}
                  onClick={() => setPending({ workspace, action: 'environment' })}
                >
                  Delete environment
                </button>
                <button
                  type="button"
                  className="btn-danger btn-compact"
                  onClick={() => setPending({ workspace, action: 'project' })}
                >
                  Delete project
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {pending?.action === 'environment' && (
        <ConfirmDialog
          title={`Delete the environment of “${pending.workspace.name}”?`}
          message={
            <>
              <p>The pod stops and its resources are freed. The project and its files stay.</p>
              <p>{user.email} can start a new environment from the project page.</p>
            </>
          }
          confirmLabel="Delete environment"
          busyLabel="Deleting…"
          busy={working}
          error={actionError}
          onConfirm={confirm}
          onCancel={closeDialog}
        />
      )}

      {pending?.action === 'share' && pending.workspace.shareToken && (
        <ConfirmDialog
          title={`Share link of “${pending.workspace.name}”`}
          message={
            <>
              <p>Anyone with this link can see the project:</p>
              <a
                className="share-dialog-link"
                href={buildShareUrl(pending.workspace.shareToken)}
                target="_blank"
                rel="noreferrer"
              >
                {buildShareUrl(pending.workspace.shareToken)}
              </a>
              <p>
                Revoking it cuts them off. The project and its files stay, and {user.email} can share
                it again with a new link.
              </p>
            </>
          }
          cancelLabel="Close"
          confirmLabel="Revoke link"
          busyLabel="Revoking…"
          busy={working}
          error={actionError}
          onConfirm={confirm}
          onCancel={closeDialog}
        />
      )}

      {pending?.action === 'project' && (
        <ConfirmDialog
          title={`Delete the project “${pending.workspace.name}”?`}
          message={
            <p>
              The project of {user.email} is deleted with all its files and its environment. This can’t
              be undone.
            </p>
          }
          confirmLabel="Delete project"
          busyLabel="Deleting…"
          busy={working}
          error={actionError}
          onConfirm={confirm}
          onCancel={closeDialog}
        />
      )}
    </section>
  )
}
