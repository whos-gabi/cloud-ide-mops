import { Link, useLocation, useSearchParams } from 'react-router-dom'
import '../admin.css'
import { SearchInput } from '../components/SearchInput'
import { useAdminUsers } from '../hooks/useAdmin'
import { formatDate, plural } from '../utils/format'

// The search and page live in the URL (?q=&page=), so Back and refresh keep them.
function listQuery(search: string, page: number) {
  const query = new URLSearchParams()
  if (search) query.set('q', search)
  if (page > 1) query.set('page', String(page))
  return query
}

export function AdminUsersPage() {
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const search = params.get('q') ?? ''
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1)
  const { data, status, error, reload } = useAdminUsers(search, page)
  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1

  // A new search starts from the first page. It replaces the history entry, so
  // Back doesn't go through every letter typed.
  const changeSearch = (value: string) => {
    if (value !== search) setParams(listQuery(value, 1), { replace: true })
  }

  return (
    <div className="layout layout-wide admin-page">
      <header className="brand">
        <span className="brand-badge">Admin</span>
        <h1>Users</h1>
        <p className="tagline">Open a user to see their sessions and workspaces.</p>
      </header>

      <section className="card" aria-labelledby="admin-users-title">
        <div className="card-header">
          <h2 id="admin-users-title" className="card-title">
            All users
          </h2>
          {data && <span className="count-pill">{data.total}</span>}
        </div>

        <SearchInput
          label="Search users by email"
          placeholder="Search by email…"
          initialValue={search}
          maxLength={254}
          onSearch={changeSearch}
        />

        {status === 'error' && (
          <div className="alert err alert-row" role="alert">
            <span>Could not load the users. {error}</span>
            <button type="button" className="alert-action" onClick={reload}>
              Try again
            </button>
          </div>
        )}

        {status === 'loading' && !data && (
          <div className="loading-state" role="status">
            <span className="spinner" aria-hidden="true" />
            Loading users…
          </div>
        )}

        {data && data.users.length === 0 && (
          <div className="empty-state">
            {/* A page past the end, e.g. an old link after users were deleted. */}
            {data.total > 0 ? (
              <>
                <p className="empty-title">There’s nothing on page {page}.</p>
                <button
                  type="button"
                  className="btn-secondary empty-action"
                  onClick={() => setParams(listQuery(search, 1))}
                >
                  Go to the first page
                </button>
              </>
            ) : (
              <p className="empty-title">{search ? `No users match “${search}”.` : 'There are no users yet.'}</p>
            )}
          </div>
        )}

        {data && data.users.length > 0 && (
          <ul className="project-list" aria-busy={status === 'loading'}>
            {data.users.map((user) => (
              <li key={user.id}>
                <Link
                  to={`/admin/users/${user.id}`}
                  state={{ from: location.search }}
                  className="project-row"
                >
                  <span className="project-info">
                    <span className="project-name">{user.email}</span>
                    <span className="project-meta">
                      Joined {formatDate(user.createdAt)} · {plural(user.activeSessions, 'active session')} ·{' '}
                      {plural(user.projects, 'project')}
                    </span>
                  </span>
                  {user.role === 'admin' && <span className="role-badge">Admin</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}

        {data && pageCount > 1 && (
          <nav className="admin-pager" aria-label="Pages">
            <button
              type="button"
              className="btn-secondary"
              disabled={page <= 1}
              onClick={() => setParams(listQuery(search, page - 1))}
            >
              Previous
            </button>
            <span>
              Page {page} of {pageCount}
            </span>
            <button
              type="button"
              className="btn-secondary"
              disabled={page >= pageCount}
              onClick={() => setParams(listQuery(search, page + 1))}
            >
              Next
            </button>
          </nav>
        )}
      </section>
    </div>
  )
}
