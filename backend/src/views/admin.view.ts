import type { Session } from '../models/session.model.js'
import type { Role, User } from '../models/user.model.js'
import { describeUserAgent } from '../utils/user-agent.js'

// What the admin API returns for users and sessions; workspaces use
// toProjectListItemView, whose share token lets an admin open the shared page.
// Never a password hash, a session token hash or file contents.

export interface AdminUserView {
  id: string
  email: string
  role: Role
  createdAt: string
  activeSessions: number
  projects: number
}

export function toAdminUserView(
  user: User,
  counts: Pick<AdminUserView, 'activeSessions' | 'projects'>,
): AdminUserView {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt.toISOString(),
    activeSessions: counts.activeSessions,
    projects: counts.projects,
  }
}

// One login from one browser. `current` marks the admin's own session, so it
// isn't revoked by mistake.
export interface AdminSessionView {
  id: string
  device: string
  createdAt: string
  lastSeenAt: string
  expiresAt: string
  current: boolean
}

export function toAdminSessionView(session: Session, currentSessionId?: string): AdminSessionView {
  return {
    id: session.id,
    device: describeUserAgent(session.userAgent),
    createdAt: session.createdAt.toISOString(),
    lastSeenAt: session.lastSeenAt.toISOString(),
    expiresAt: session.expiresAt.toISOString(),
    current: session.id === currentSessionId,
  }
}
