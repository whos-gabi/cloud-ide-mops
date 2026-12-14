import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export function GuestRoute() {
  const { user, isLoading } = useAuth()
  const from = (useLocation().state as { from?: { pathname: string } } | null)?.from

  if (isLoading) {
    return (
      <div className="layout">
        <main className="card">
          <div className="loading-state">Checking your session…</div>
        </main>
      </div>
    )
  }

  // Back to the page that sent the user to log in, if any.
  return user ? <Navigate to={from?.pathname || '/dashboard'} replace /> : <Outlet />
}