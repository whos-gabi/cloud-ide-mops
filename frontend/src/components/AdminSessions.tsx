import { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { adminApi } from '../api/admin.api'
import { ApiError } from '../api/client'
import { useAdminSessions } from '../hooks/useAdmin'
import type { AdminSession, AdminUserOutletContext } from '../types/admin'
import { formatDate, formatDateTime } from '../utils/format'
import { ConfirmDialog } from './ConfirmDialog'

/** /admin/users/:userId/sessions: where the user is logged in, one row per browser. */
export function AdminSessions() {
  const { user, refreshUser } = useOutletContext<AdminUserOutletContext>()
  const { data: sessions, status, error, reload, setData } = useAdminSessions(user.id)
  const [pending, setPending] = useState<AdminSession | null>(null)
  const [revoking, setRevoking] = useState(false)
  const [revokeError, setRevokeError] = useState<string | null>(null)

  const closeDialog = () => {
    setPending(null)
    setRevokeError(null)
  }

  const removed = (sessionId: string) => {
    setData((list) => list?.filter((s) => s.id !== sessionId) ?? list)
    closeDialog()
    refreshUser()
  }

  const confirmRevoke = async () => {
    if (!pending || revoking) return
    setRevoking(true)
    setRevokeError(null)
    try {
      await adminApi.revokeSession(user.id, pending.id)
      removed(pending.id)
    } catch (err) {
      // Already over (it expired, or the user logged out): the same outcome.
      if (err instanceof ApiError && err.status === 404) removed(pending.id)
      else setRevokeError(err instanceof ApiError ? err.message : 'Could not reach the server.')
    } finally {
      setRevoking(false)
    }
  }

  return (
    <section className="card" aria-labelledby="admin-sessions-title">
      <div className="card-header">
        <div>
          <h2 id="admin-sessions-title" className="card-title">
            Active sessions
          </h2>
          <p className="card-subtitle">One for each browser the user is logged in on.</p>
        </div>
        {sessions && <span className="count-pill">{sessions.length}</span>}
      </div>

      {status === 'error' && (
        <div className="alert err alert-row" role="alert">
          <span>Could not load the sessions. {error}</span>
          <button type="button" className="alert-action" onClick={reload}>
            Try again
          </button>
        </div>
      )}

      {status === 'loading' && !sessions && (
        <div className="loading-state" role="status">
          <span className="spinner" aria-hidden="true" />
          Loading sessions…
        </div>
      )}

      {sessions && sessions.length === 0 && (
        <div className="empty-state">
          <p className="empty-title">No active sessions.</p>
          <p>The user isn’t logged in anywhere.</p>
        </div>
      )}

      {sessions && sessions.length > 0 && (
        <ul className="project-list">
          {sessions.map((session) => (
            <li key={session.id} className="project-item admin-item">
              <div className="project-row">
                <span className="project-info">
                  <span className="project-name">
                    {session.device}
                    {session.current && <span className="role-badge is-current">This browser</span>}
                  </span>
                  <span className="project-meta">
                    Last active <time dateTime={session.lastSeenAt}>{formatDateTime(session.lastSeenAt)}</time>
                    {' · '}Logged in <time dateTime={session.createdAt}>{formatDateTime(session.createdAt)}</time>
                    {' · '}Expires <time dateTime={session.expiresAt}>{formatDate(session.expiresAt)}</time>
                  </span>
                </span>
              </div>
              <button
                type="button"
                className="btn-danger btn-compact"
                disabled={session.current}
                title={session.current ? 'This is your own session. Use Log out instead.' : undefined}
                onClick={() => setPending(session)}
              >
                Revoke
              </button>
            </li>
          ))}
        </ul>
      )}

      {pending && (
        <ConfirmDialog
          title={`Revoke the session on ${pending.device}?`}
          message={
            <p>
              {user.email} will be logged out on that browser. Their other sessions stay.
            </p>
          }
          confirmLabel="Revoke"
          busyLabel="Revoking…"
          busy={revoking}
          error={revokeError}
          onConfirm={confirmRevoke}
          onCancel={closeDialog}
        />
      )}
    </section>
  )
}
