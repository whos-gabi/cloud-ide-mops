import {
  Navigate,
  Route,
  RouterProvider,
  createBrowserRouter,
  createRoutesFromElements,
} from 'react-router-dom'
import './App.css'
import { AdminRoute } from './components/AdminRoute'
import { AdminSessions } from './components/AdminSessions'
import { AdminWorkspaces } from './components/AdminWorkspaces'
import { GuestRoute } from './components/GuestRoute'
import { ProtectedRoute } from './components/ProtectedRoute'
import { AuthProvider } from './context/AuthContext'
import { AdminUserIndex, AdminUserPage } from './pages/AdminUserPage'
import { AdminUsersPage } from './pages/AdminUsersPage'
import { DashboardPage } from './pages/DashboardPage'
import { LoginPage } from './pages/LoginPage'
import { ProjectPage } from './pages/ProjectPage'
import { RegisterPage } from './pages/RegisterPage'
import { SharedProjectPage } from './pages/SharedProjectPage'

// Router „de date” (createBrowserRouter), nu <BrowserRouter>: doar așa merge
// useBlocker, cu care editorul (US07) cere confirmare înainte să pleci din
// proiect cu fișiere nesalvate.
const router = createBrowserRouter(
  createRoutesFromElements(
    <>
      <Route element={<GuestRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>

      <Route path="/share/:token" element={<SharedProjectPage />} />

      <Route element={<ProtectedRoute />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/projects/:projectId" element={<ProjectPage />} />

        <Route element={<AdminRoute />}>
          <Route path="/admin" element={<AdminUsersPage />} />
          <Route path="/admin/users/:userId" element={<AdminUserPage />}>
            <Route index element={<AdminUserIndex />} />
            <Route path="sessions" element={<AdminSessions />} />
            <Route path="workspaces" element={<AdminWorkspaces />} />
          </Route>
        </Route>
        {/* Aici vei adăuga ușor paginile viitoare. */}
      </Route>

      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </>,
  ),
)

export default function App() {
  return (
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  )
}
