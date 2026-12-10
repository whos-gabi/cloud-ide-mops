import { config } from '../config/config.js'
import { HttpError } from '../errors/http-error.js'
import type { Session } from '../models/session.model.js'
import type { Role, User } from '../models/user.model.js'
import { projectRepository } from '../repositories/project.repository.js'
import { sessionRepository } from '../repositories/session.repository.js'
import { userRepository } from '../repositories/user.repository.js'
import { isUuid } from '../utils/uuid.js'
import type { ListUsersQuery, SearchWorkspacesQuery } from '../validators/admin.validator.js'
import { environmentService, type ProjectWithStatus } from './environment.service.js'
import { projectService } from './project.service.js'

export interface UserCounts {
  activeSessions: number
  projects: number
}

export interface UserWithCounts {
  user: User
  counts: UserCounts
}

export interface UserPage {
  users: UserWithCounts[]
  page: number
  pageSize: number
  total: number
}

// What an admin can see and do. The routes check the role; this only does the work.
export class AdminService {
  // Newest accounts first; `search` matches part of the email.
  async listUsers({ search, page }: ListUsersQuery): Promise<UserPage> {
    const pageSize = config.admin.usersPageSize
    const [users, total] = await userRepository.search(search, (page - 1) * pageSize, pageSize)
    return { users: await this.withCounts(users), page, pageSize, total }
  }

  async getUser(userId: string): Promise<UserWithCounts> {
    const [user] = await this.withCounts([await this.findUser(userId)])
    return user
  }

  // One per login, i.e. per browser; most recently used first.
  async listSessions(userId: string): Promise<Session[]> {
    const user = await this.findUser(userId)
    return sessionRepository.findActiveByUser(user.id)
  }

  // Logs the user out on that device only, like their own logout would (US03).
  async revokeSession(userId: string, sessionId: string): Promise<void> {
    const user = await this.findUser(userId)
    const deleted = isUuid(sessionId) && (await sessionRepository.deleteOwned(sessionId, user.id))
    if (!deleted) {
      throw new HttpError(404, 'SESSION_NOT_FOUND', 'Session not found. It may have ended already.')
    }
  }

  // The user's projects, each with its environment's status.
  async listWorkspaces(userId: string, { search }: SearchWorkspacesQuery): Promise<ProjectWithStatus[]> {
    const user = await this.findUser(userId)
    return environmentService.withStatuses(await projectRepository.searchByUser(user.id, search))
  }

  // US16's delete on one of the user's projects: the environment goes, the files stay.
  async deleteEnvironment(userId: string, projectId: string): Promise<void> {
    const user = await this.findUser(userId)
    const project = await projectService.getOwned(user.id, projectId)
    await environmentService.delete(project)
  }

  // US06's delete on one of the user's projects: the project, its files and its environment.
  async deleteProject(userId: string, projectId: string): Promise<void> {
    const user = await this.findUser(userId)
    await projectService.delete(user.id, projectId)
  }

  // US20's revoke on one of the user's projects: the link stops working, the project stays.
  async revokeShareLink(userId: string, projectId: string): Promise<void> {
    const user = await this.findUser(userId)
    await projectService.revokeShareLink(user.id, projectId)
  }

  // For the admin:grant and admin:revoke scripts. False if there's no such account.
  async setRole(email: string, role: Role): Promise<boolean> {
    return userRepository.setRoleByEmail(email.trim().toLowerCase(), role)
  }

  private async findUser(userId: string): Promise<User> {
    const user = isUuid(userId) ? await userRepository.findById(userId) : null
    if (!user) throw new HttpError(404, 'USER_NOT_FOUND', 'User not found.')
    return user
  }

  private async withCounts(users: User[]): Promise<UserWithCounts[]> {
    const ids = users.map((user) => user.id)
    const [sessions, projects] = await Promise.all([
      sessionRepository.countActiveByUsers(ids),
      projectRepository.countByUsers(ids),
    ])
    return users.map((user) => ({
      user,
      counts: { activeSessions: sessions.get(user.id) ?? 0, projects: projects.get(user.id) ?? 0 },
    }))
  }
}

export const adminService = new AdminService()
