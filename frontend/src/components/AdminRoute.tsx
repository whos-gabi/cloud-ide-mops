import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

// Inside ProtectedRoute, so the user is loaded. Others go to their dashboard;
// this only hides the pages: the backend checks the role on every request.
export function AdminRoute() {
  const { user } = useAuth()
  return user?.role === 'admin' ? <Outlet /> : <Navigate to="/dashboard" replace />
}
