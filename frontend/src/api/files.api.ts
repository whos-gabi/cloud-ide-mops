import { apiRequest } from './client'
import type { CreateFileEntryInput, FileEntry, FileEntryType, MoveFileEntryInput } from '../types/file'

function filesEndpoint(projectId: string, query?: Record<string, string>) {
  const endpoint = `/projects/${encodeURIComponent(projectId)}/files`
  const search = query ? new URLSearchParams(query).toString() : ''
  return search ? `${endpoint}?${search}` : endpoint
}

function sharedFilesEndpoint(token: string, suffix = '', query?: Record<string, string>) {
  const endpoint = `/shared/${encodeURIComponent(token)}/files${suffix}`
  const search = query ? new URLSearchParams(query).toString() : ''
  return search ? `${endpoint}?${search}` : endpoint
}

export const filesApi = {
  // Un singur nivel: conținutul directorului `path` ('' = rădăcina proiectului).
  list: (projectId: string, path = '') =>
    apiRequest<{ path: string; entries: FileEntry[] }>(
      filesEndpoint(projectId, path ? { path } : undefined),
    ),

  // US21 (RF11): listare read-only pentru vizitatori prin share token.
  sharedList: (token: string, path = '') =>
    apiRequest<{ path: string; entries: FileEntry[] }>(
      sharedFilesEndpoint(token, '', path ? { path } : undefined),
    ),

  create: (projectId: string, input: CreateFileEntryInput) =>
    apiRequest<{ entry: FileEntry }>(filesEndpoint(projectId), {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  // US07: conținutul unui fișier text, pentru editor.
  read: (projectId: string, path: string) =>
    apiRequest<{ path: string; content: string }>(`${filesEndpoint(projectId)}/content?${new URLSearchParams({ path })}`),

  // US21 (RF11): citire read-only a unui fișier text prin share token.
  sharedRead: (token: string, path: string) =>
    apiRequest<{ path: string; content: string }>(
      sharedFilesEndpoint(token, '/content', { path }),
    ),

  // Înlocuiește tot conținutul fișierului. Trimis ca text, nu ca JSON.
  save: (projectId: string, path: string, content: string) =>
    apiRequest<void>(`${filesEndpoint(projectId)}/content?${new URLSearchParams({ path })}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      body: content,
    }),

  // US09: rename (same parent) or move (another parent); a folder moves with
  // everything in it.
  move: (projectId: string, input: MoveFileEntryInput) =>
    apiRequest<{ entry: { name: string; path: string } }>(`${filesEndpoint(projectId)}/move`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  // Un director se șterge împreună cu tot ce conține.
  remove: (projectId: string, path: string, type: FileEntryType) =>
    apiRequest<void>(filesEndpoint(projectId, { path, type }), { method: 'DELETE' }),
}