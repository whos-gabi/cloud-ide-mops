import type { WorkspaceStatus } from '../clients/workspace-manager.client.js'
import type { Language, Project } from '../models/project.model.js'

// What the API returns for a project; the workspace stays internal.
export interface ProjectView {
  id: string
  name: string
  language: Language
  shareToken: string | null
  createdAt: string
  updatedAt: string
}

export function toProjectView(project: Project): ProjectView {
  return {
    id: project.id,
    name: project.name,
    language: project.language,
    shareToken: project.shareToken ?? null,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  }
}

// In project lists (US05, admin panel): also the environment's status, null
// when workspace-manager couldn't tell.
export interface ProjectListItemView extends ProjectView {
  status: WorkspaceStatus | null
}

export function toProjectListItemView(project: Project, status: WorkspaceStatus | null): ProjectListItemView {
  return { ...toProjectView(project), status }
}
