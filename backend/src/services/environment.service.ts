import { setTimeout as sleep } from 'node:timers/promises'
import { WorkspaceManagerError, workspaceManager, type WorkspaceStatus } from '../clients/workspace-manager.client.js'
import { config } from '../config/config.js'
import { HttpError } from '../errors/http-error.js'
import type { Project } from '../models/project.model.js'

// workspace-manager's answer, as one for the user. Its status never reaches
// the browser as is (its 401 would look like a lost session).
function toHttpError(err: unknown): unknown {
  if (!(err instanceof WorkspaceManagerError)) return err
  if (err.status === 503) {
    return new HttpError(503, 'WORKSPACE_UNAVAILABLE', 'The environment service is not responding. Try again.')
  }
  console.error('workspace-manager error:', err)
  return new HttpError(502, 'WORKSPACE_ERROR', 'The project’s environment returned an error. Try again.')
}

export interface ProjectWithStatus {
  project: Project
  status: WorkspaceStatus | null
}

// The project’s environment: the pod that runs its code (US14–US16). The files
// are on a volume of their own and outlive it.
export class EnvironmentService {
  async status(project: Project): Promise<WorkspaceStatus> {
    try {
      return await workspaceManager.getStatus(project.workspaceId)
    } catch (err) {
      throw toHttpError(err)
    }
  }

  // For lists: a status that can't be read is null, so one project doesn't
  // fail the whole list.
  async withStatuses(projects: Project[]): Promise<ProjectWithStatus[]> {
    return Promise.all(
      projects.map(async (project) => ({ project, status: await this.status(project).catch(() => null) })),
    )
  }

  // A deleted environment (US16) is created again, with the same files.
  async start(project: Project): Promise<WorkspaceStatus> {
    try {
      await workspaceManager.startWorkspace(project.workspaceId)
      return await workspaceManager.getStatus(project.workspaceId)
    } catch (err) {
      throw toHttpError(err)
    }
  }

  // US21 (RF11): ensures the project's workspace is running and its file agent
  // responds before a visitor reads the shared file tree or file contents.
  async ensureRunning(project: Project): Promise<void> {
    try {
      const currentStatus = await workspaceManager.getStatus(project.workspaceId)
      if (currentStatus !== 'running') {
        await workspaceManager.startWorkspace(project.workspaceId)
      }
    } catch (err) {
      throw toHttpError(err)
    }

    const { readyTimeoutMs, retryIntervalMs } = config.workspaceManager
    const deadline = Date.now() + readyTimeoutMs

    for (;;) {
      try {
        await workspaceManager.listDirectory(project.workspaceId, '')
        return
      } catch (err) {
        if (!(err instanceof WorkspaceManagerError)) throw err
        if (err.status !== 503 || Date.now() + retryIntervalMs > deadline) {
          throw toHttpError(err)
        }
      }
      await sleep(retryIntervalMs)
    }
  }

  // US15. Stops the pod; the files stay and the next start brings them back.
  // A deleted environment (US16) has nothing to stop and stays deleted.
  async stop(project: Project): Promise<WorkspaceStatus> {
    try {
      if ((await workspaceManager.getStatus(project.workspaceId)) === 'deleted') return 'deleted'
      await workspaceManager.stopWorkspace(project.workspaceId)
      return await workspaceManager.getStatus(project.workspaceId)
    } catch (err) {
      throw toHttpError(err)
    }
  }

  // US16. Frees the environment's resources; the project and its files stay.
  async delete(project: Project): Promise<void> {
    try {
      await workspaceManager.deleteEnvironment(project.workspaceId)
    } catch (err) {
      throw toHttpError(err)
    }
  }
}

export const environmentService = new EnvironmentService()