import { Link, NavLink, Outlet, useLocation, useParams } from 'react-router-dom'
import '../admin.css'
import { useAdminUser } from '../hooks/useAdmin'
import type { AdminUserOutletContext } from '../types/admin'
import { formatDate } from '../utils/format'

export function AdminUserPage() {
  const { userId = '' } = useParams()
  // Another user means fresh state.
  return <AdminUserDetails key={userId} userId={userId} />
}

function AdminUserDetails({ userId }: { userId: string }) {
  const location = useLocation()
  // Back to the list with the search and page it had, when we came from it.
  const from = (location.state as { from?: string } | null)?.from ?? ''
  const { data: user, status, error, errorStatus, reload } = useAdminUser(userId)

  return (
    <div className="layout layout-wide admin-page">
      <Link to={`/admin${from}`} className="back-link">
        ← All users
      </Link>

      {!user && status === 'loading' && (
        <div className="card loading-state" role="status">
          <span className="spinner" aria-hidden="true" />
          Loading user…
        </div>
      )}

      {!user && status === 'error' && errorStatus === 404 && (
        <div className="card empty-state">
          <p className="empty-title">This user doesn’t exist.</p>
          <p>The account may have been deleted.</p>
        </div>
      )}

      {!user && status === 'error' && errorStatus !== 404 && (
        <div className="alert err alert-row" role="alert">
          <span>Could not load the user. {error}</span>
          <button type="button" className="alert-action" onClick={reload}>
            Try again
          </button>
        </div>
      )}

      {user && (
        <>
          <section className="card" aria-label="User">
            <div className="profile-header">
              <div className="avatar">{user.email.slice(0, 2)}</div>
              <div>
                <div className="profile-title">
                  {user.email}
                  {user.role === 'admin' && <span className="role-badge">Admin</span>}
                </div>
                <div className="profile-subtitle admin-subtitle">Joined {formatDate(user.createdAt)}</div>
              </div>
            </div>
            <div className="meta-list">
              <div className="meta-item">
                <span className="meta-label">User ID</span>
                <span className="meta-value">{user.id}</span>
              </div>
              <div className="meta-item">
                <span className="meta-label">Role</span>
                <span className="meta-value">{user.role}</span>
              </div>
            </div>
          </section>

          <nav className="tabs admin-tabs" aria-label="User details">
            <NavLink to="sessions" state={location.state} className="tab">
              Sessions <span className="count-pill">{user.activeSessions}</span>
            </NavLink>
            <NavLink to="workspaces" state={location.state} className="tab">
              Workspaces <span className="count-pill">{user.projects}</span>
            </NavLink>
          </nav>

          <Outlet context={{ user, refreshUser: reload } satisfies AdminUserOutletContext} />
        </>
      )}
    </div>
  )
}

/** /admin/users/:userId before Sessions or Workspaces is picked. */
export function AdminUserIndex() {
  return (
    <div className="empty-state">
      Choose <strong>Sessions</strong> or <strong>Workspaces</strong> above.
    </div>
  )
}
