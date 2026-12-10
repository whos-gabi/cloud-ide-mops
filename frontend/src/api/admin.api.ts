import { apiRequest } from './client'
import type { AdminSession, AdminUser, AdminUserPage, AdminWorkspace } from '../types/admin'

const userPath = (userId: string) => `/admin/users/${encodeURIComponent(userId)}`

export const adminApi = {
  listUsers: (search: string, page: number) =>
    apiRequest<AdminUserPage>(`/admin/users?${new URLSearchParams({ search, page: String(page) })}`),

  getUser: (userId: string) => apiRequest<{ user: AdminUser }>(userPath(userId)),

  listSessions: (userId: string) => apiRequest<{ sessions: AdminSession[] }>(`${userPath(userId)}/sessions`),

  // Logs the user out on that browser only.
  revokeSession: (userId: string, sessionId: string) =>
    apiRequest<void>(`${userPath(userId)}/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' }),

  listWorkspaces: (userId: string, search: string) =>
    apiRequest<{ workspaces: AdminWorkspace[] }>(`${userPath(userId)}/workspaces?${new URLSearchParams({ search })}`),

  // US06's delete: the project, its files and its environment. Can't be undone.
  deleteProject: (userId: string, projectId: string) =>
    apiRequest<void>(`${userPath(userId)}/workspaces/${encodeURIComponent(projectId)}`, { method: 'DELETE' }),

  // US20's revoke: the share link stops working, the project stays.
  revokeShareLink: (userId: string, projectId: string) =>
    apiRequest<void>(`${userPath(userId)}/workspaces/${encodeURIComponent(projectId)}/share`, {
      method: 'DELETE',
    }),

  // US16's delete: the environment goes, the project and its files stay.
  deleteEnvironment: (userId: string, projectId: string) =>
    apiRequest<void>(`${userPath(userId)}/workspaces/${encodeURIComponent(projectId)}/environment`, {
      method: 'DELETE',
    }),
}
