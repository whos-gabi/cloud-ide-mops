import { WorkspaceManagerError, workspaceManager, type WorkspaceStatus } from '../clients/workspace-manager.client.js'
import { HttpError } from '../errors/http-error.js'
import type { Project } from '../models/project.model.js'

// workspace-manager's answer, as one for the user. Its status never reaches
// the browser as is (its 401 would look like a lost session).
function toHttpError(err: unknown): unknown {
  if (!(err instanceof WorkspaceManagerError)) return err
  if (err.status === 503) {
    return new HttpError(503, 'WORKSPACE_UNAVAILABLE', 'Serviciul care gestionează mediile de lucru nu răspunde. Încearcă din nou.')
  }
  console.error('workspace-manager error:', err)
  return new HttpError(502, 'WORKSPACE_ERROR', 'Mediul de lucru al proiectului a răspuns cu o eroare. Încearcă din nou.')
}

// The project's environment: the pod that runs its code (US14–US16). The files
// are on a volume of their own and outlive it.
export class EnvironmentService {
  async status(project: Project): Promise<WorkspaceStatus> {
    try {
      return await workspaceManager.getStatus(project.workspaceId)
    } catch (err) {
      throw toHttpError(err)
    }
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
