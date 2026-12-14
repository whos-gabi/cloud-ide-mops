import { randomBytes, randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { WorkspaceManagerError, workspaceManager } from '../clients/workspace-manager.client.js'
import { config } from '../config/config.js'
import { isUniqueViolation } from '../database/errors.js'
import { runInTransaction } from '../database/transaction.js'
import { HttpError } from '../errors/http-error.js'
import type { Project } from '../models/project.model.js'
import { projectRepository, type NewProject } from '../repositories/project.repository.js'
import type { CreateProjectInput, RenameProjectInput } from '../validators/project.validator.js'
import { environmentService, type ProjectWithStatus } from './environment.service.js'
import { STARTER_FILES } from './starter-files.js'

const NAME_TAKEN = 'You already have a project with this name.'
// Advisory lock class for "one project creation at a time per user".
const PROJECT_LOCK_CLASS = 7_231_002
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export class ProjectService {
  // US05. With each environment's status, so the list can show a deleted one.
  async list(userId: string): Promise<ProjectWithStatus[]> {
    return environmentService.withStatuses(await projectRepository.findByUser(userId))
  }

  // The same 404 for a project that doesn't exist and one that isn't the
  // user's, so IDs of other people's projects can't be probed.
  async getOwned(userId: string, projectId: string): Promise<Project> {
    const project = UUID.test(projectId) ? await projectRepository.findOwned(projectId, userId) : null
    if (!project) throw new HttpError(404, 'PROJECT_NOT_FOUND', 'Project not found.')
    return project
  }

  // US04. The row is saved first, so the unique index settles two simultaneous
  // requests for the same name; then the project gets its workspace and starter
  // file. If that fails, both are removed again and the name is free.
  async create(userId: string, { name, language }: CreateProjectInput): Promise<Project> {
    const project = await this.reserve({ userId, name, language, workspaceId: `ws-${randomUUID()}` })

    try {
      await this.setUpWorkspace(project)
    } catch (err) {
      console.error(`project ${project.id}: workspace ${project.workspaceId} could not be set up:`, err)
      await workspaceManager.deleteWorkspace(project.workspaceId).catch((cleanupErr: unknown) => {
        console.error(`project ${project.id}: workspace ${project.workspaceId} left behind:`, cleanupErr)
      })
      await projectRepository.delete(project.id).catch((cleanupErr: unknown) => {
        console.error(`project ${project.id}: row left behind:`, cleanupErr)
      })
      throw new HttpError(
        503,
        'WORKSPACE_UNAVAILABLE',
        'Could not set up the project’s environment. Try again.',
      )
    }
    return project
  }

  // US06. Same rules as at creation: the unique index refuses a name the user
  // already has (any letter case), except the project's own.
  async rename(userId: string, projectId: string, { name }: RenameProjectInput): Promise<Project> {
    const project = await this.getOwned(userId, projectId)
    try {
      await projectRepository.rename(project.id, name)
    } catch (err) {
      if (isUniqueViolation(err, 'UQ_projects_userId_name')) {
        throw new HttpError(409, 'PROJECT_NAME_TAKEN', NAME_TAKEN, { name: NAME_TAKEN })
      }
      throw err
    }
    return this.getOwned(userId, projectId)
  }

  // US06. The workspace (environment and files) goes first: if that fails the
  // project stays, so the user can try again instead of leaving it behind.
  async delete(userId: string, projectId: string): Promise<void> {
    const project = await this.getOwned(userId, projectId)
    try {
      await workspaceManager.deleteWorkspace(project.workspaceId)
    } catch (err) {
      console.error(`project ${project.id}: workspace ${project.workspaceId} could not be deleted:`, err)
      throw new HttpError(
        503,
        'WORKSPACE_UNAVAILABLE',
        'Could not delete the project’s environment. Try again.',
      )
    }
    await projectRepository.delete(project.id)
  }

  // Saves the row, if the name is free and the user is under the limit. The
  // lock makes a user's simultaneous requests count one after the other.
  private async reserve(data: NewProject): Promise<Project> {
    const { maxPerUser } = config.projects
    try {
      return await runInTransaction(async (manager) => {
        await manager.query('SELECT pg_advisory_xact_lock($1, hashtext($2))', [PROJECT_LOCK_CLASS, data.userId])
        if ((await projectRepository.countByUser(data.userId, manager)) >= maxPerUser) {
          throw new HttpError(409, 'PROJECT_LIMIT_REACHED', `You can have at most ${maxPerUser} projects.`)
        }
        return projectRepository.create(data, manager)
      })
    } catch (err) {
      if (isUniqueViolation(err, 'UQ_projects_userId_name')) {
        throw new HttpError(409, 'PROJECT_NAME_TAKEN', NAME_TAKEN, { name: NAME_TAKEN })
      }
      throw err
    }
  }

  private async setUpWorkspace(project: Project): Promise<void> {
    await workspaceManager.createWorkspace(project.workspaceId, project.userId)

    // The file agent answers 503 until the workspace's pod is up, so retry.
    const { readyTimeoutMs, retryIntervalMs } = config.workspaceManager
    const deadline = Date.now() + readyTimeoutMs
    const starter = STARTER_FILES[project.language]
    for (;;) {
      try {
        await workspaceManager.createFile(project.workspaceId, starter.path, starter.content)
        return
      } catch (err) {
        if (!(err instanceof WorkspaceManagerError)) throw err
        // The workspace is brand new, so the file can only exist if an earlier
        // attempt wrote it before failing to answer.
        if (err.status === 409) return
        if (err.status !== 503 || Date.now() + retryIntervalMs > deadline) throw err
      }
      await sleep(retryIntervalMs)
    }
  }

  // RF10. Creates the project's share link from a cryptographically random token.
  // If it already has one, returns it: a new one would cut off whoever has the old one.
  async generateShareLink(userId: string, projectId: string): Promise<Project> {
    const project = await this.getOwned(userId, projectId)
    if (project.shareToken) return project
    const token = randomBytes(24).toString('base64url')

    try {
      await runInTransaction(async (manager) => {
        await projectRepository.setShareToken(project.id, token, manager)
      })
    } catch (err) {
      if (isUniqueViolation(err, 'UQ_projects_shareToken')) {
        throw new HttpError(409, 'SHARE_TOKEN_CONFLICT', 'Could not generate a unique share link. Try again.')
      }
      throw err
    }

    return this.getOwned(userId, projectId)
  }

  // US20 / RF10. Revokes any active share link for the project.
  async revokeShareLink(userId: string, projectId: string): Promise<Project> {
    const project = await this.getOwned(userId, projectId)
    await runInTransaction(async (manager) => {
      await projectRepository.setShareToken(project.id, null, manager)
    })
    return this.getOwned(userId, projectId)
  }

  // RF10. Public lookup by share token (404 if missing or invalid).
  async getByShareToken(shareToken: string): Promise<Project> {
    if (!shareToken || shareToken.length > 64) {
      throw new HttpError(404, 'PROJECT_NOT_FOUND', 'Shared project not found.')
    }
    const project = await projectRepository.findByShareToken(shareToken)
    if (!project) {
      throw new HttpError(404, 'PROJECT_NOT_FOUND', 'Shared project not found.')
    }
    return project
  }

  // US21. Visitors see the project only while its environment runs; opening the
  // link never starts it, since the owner may have stopped or deleted it.
  async getShared(shareToken: string): Promise<Project> {
    const project = await this.getByShareToken(shareToken)
    if ((await environmentService.status(project)) !== 'running') {
      throw new HttpError(503, 'PROJECT_UNAVAILABLE', 'This project isn’t available right now. Try again later.')
    }
    return project
  }


  // US22 / RF12. Clones a shared project (DB row + new workspace + recursive files)
  // into the authenticated user's account without mutating the source project.
  async copySharedProject(userId: string, shareToken: string): Promise<Project> {
    const source = await this.getShared(shareToken)

    const copyName = await this.pickCopyName(userId, source.name)
    const project = await this.reserve({
      userId,
      name: copyName,
      language: source.language,
      workspaceId: `ws-${randomUUID()}`,
    })

    try {
      await workspaceManager.createWorkspace(project.workspaceId, project.userId)
      await this.waitForWorkspaceReady(project.workspaceId)
      await this.copyDirectoryContents(source.workspaceId, project.workspaceId, '')
      return project
    } catch (err) {
      console.error(`project ${project.id}: copy from ${source.id} failed:`, err)
      await workspaceManager.deleteWorkspace(project.workspaceId).catch((cleanupErr: unknown) => {
        console.error(`project ${project.id}: workspace ${project.workspaceId} left behind:`, cleanupErr)
      })
      await projectRepository.delete(project.id).catch((cleanupErr: unknown) => {
        console.error(`project ${project.id}: row left behind:`, cleanupErr)
      })
      throw new HttpError(
        503,
        'WORKSPACE_UNAVAILABLE',
        'Could not copy the project’s environment. Try again.',
      )
    }
  }

  private async pickCopyName(userId: string, baseName: string): Promise<string> {
    const existing = await projectRepository.findByUser(userId)
    const taken = new Set(existing.map((p) => p.name.toLowerCase()))

    const firstCandidate = `${baseName} (Copy)`
    if (!taken.has(firstCandidate.toLowerCase())) return firstCandidate

    let index = 2
    for (;;) {
      const candidate = `${baseName} (Copy ${index})`
      if (!taken.has(candidate.toLowerCase())) return candidate
      index += 1
    }
  }

  private async waitForWorkspaceReady(workspaceId: string): Promise<void> {
    const { readyTimeoutMs, retryIntervalMs } = config.workspaceManager
    const deadline = Date.now() + readyTimeoutMs

    for (;;) {
      try {
        await workspaceManager.listDirectory(workspaceId, '')
        return
      } catch (err) {
        if (!(err instanceof WorkspaceManagerError)) throw err
        if (err.status !== 503 || Date.now() + retryIntervalMs > deadline) throw err
      }
      await sleep(retryIntervalMs)
    }
  }

  private async copyDirectoryContents(
    sourceWorkspaceId: string,
    targetWorkspaceId: string,
    dirPath: string,
  ): Promise<void> {
    const listing = await workspaceManager.listDirectory(sourceWorkspaceId, dirPath)
    for (const child of listing.children ?? []) {
      const childPath = dirPath ? `${dirPath}/${child.name}` : child.name
      if (child.type === 'directory') {
        await workspaceManager.createDirectory(targetWorkspaceId, childPath)
        await this.copyDirectoryContents(sourceWorkspaceId, targetWorkspaceId, childPath)
      } else if (child.type === 'file') {
        const bytes = await workspaceManager.readFile(sourceWorkspaceId, childPath)
        await workspaceManager.createFile(targetWorkspaceId, childPath, bytes)
      }
    }
  }
}

export const projectService = new ProjectService()