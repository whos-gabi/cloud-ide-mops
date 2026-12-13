import { apiRequest } from './client'
import type { CreateProjectInput, Project } from '../types/project'

export const projectsApi = {
  list: () => apiRequest<{ projects: Project[] }>('/projects'),

  get: (projectId: string) =>
    apiRequest<{ project: Project }>(`/projects/${encodeURIComponent(projectId)}`),

  // Poate dura până la ~60 de secunde: serverul pornește mediul proiectului
  // și scrie fișierul de pornire înainte să răspundă.
  create: (input: CreateProjectInput) =>
    apiRequest<{ project: Project }>('/projects', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  // US06: aceleași reguli pentru nume ca la creare.
  rename: (projectId: string, name: string) =>
    apiRequest<{ project: Project }>(`/projects/${encodeURIComponent(projectId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }),

  // Șterge proiectul, fișierele și mediul lui de lucru.
  remove: (projectId: string) =>
    apiRequest<void>(`/projects/${encodeURIComponent(projectId)}`, { method: 'DELETE' }),

  share: (projectId: string) =>
    apiRequest<{ project: Project }>(`/projects/${encodeURIComponent(projectId)}/share`, {
      method: 'POST',
    }),

  revokeShare: (projectId: string) =>
    apiRequest<{ project: Project }>(`/projects/${encodeURIComponent(projectId)}/share`, {
      method: 'DELETE',
    }),

  getShared: (token: string) =>
    apiRequest<{ project: Omit<Project, 'shareToken' | 'status'> }>(
      `/shared/${encodeURIComponent(token)}`,
    ),

  copyShared: (token: string) =>
    apiRequest<{ project: Project }>(`/shared/${encodeURIComponent(token)}/copy`, {
      method: 'POST',
    }),
}