import type { Role } from './auth'
import type { EnvironmentStatus } from './environment'
import type { Language } from './project'

export interface AdminUser {
  id: string
  email: string
  role: Role
  createdAt: string
  activeSessions: number
  projects: number
}

export interface AdminUserPage {
  users: AdminUser[]
  page: number
  pageSize: number
  total: number
}

/** One login from one browser. `current` is the admin's own session. */
export interface AdminSession {
  id: string
  device: string
  createdAt: string
  lastSeenAt: string
  expiresAt: string
  current: boolean
}

/** A user's project and its environment; `status` is null when the server couldn't tell. */
export interface AdminWorkspace {
  id: string
  name: string
  language: Language
  createdAt: string
  updatedAt: string
  status: EnvironmentStatus | null
  /** The active share link's token (US19), null when the project isn't shared. */
  shareToken: string | null
}

/** What the user page gives its Sessions and Workspaces tabs. */
export interface AdminUserOutletContext {
  user: AdminUser
  /** Reloads the user (and the counts on the tabs) after a change. */
  refreshUser: () => void
}
