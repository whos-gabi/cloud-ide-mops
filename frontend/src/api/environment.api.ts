import { apiRequest } from './client'
import type { EnvironmentStatus } from '../types/environment'

const endpoint = (projectId: string) => `/projects/${encodeURIComponent(projectId)}/environment`

export const environmentApi = {
  get: (projectId: string) => apiRequest<{ status: EnvironmentStatus }>(endpoint(projectId)),

  // Un mediu șters (US16) se creează din nou, cu aceleași fișiere.
  start: (projectId: string) =>
    apiRequest<{ status: EnvironmentStatus }>(`${endpoint(projectId)}/start`, { method: 'POST' }),

  // US15: oprește mediul; fișierele rămân, iar următoarea pornire le regăsește.
  stop: (projectId: string) =>
    apiRequest<{ status: EnvironmentStatus }>(`${endpoint(projectId)}/stop`, { method: 'POST' }),

  // US16: șterge mediul de lucru; proiectul și fișierele rămân.
  remove: (projectId: string) => apiRequest<void>(endpoint(projectId), { method: 'DELETE' }),
}
