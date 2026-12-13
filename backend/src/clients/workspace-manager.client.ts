import { config } from '../config/config.js'

// A failed call to workspace-manager (workspace-manager/API.md). `status` is its
// HTTP status, or 503 if it couldn't be reached at all.
export class WorkspaceManagerError extends Error {
  readonly status: number

  constructor(status: number, message: string, options?: ErrorOptions) {
    super(message, options)
    this.status = status
  }
}

interface RequestOptions {
  query?: Record<string, string>
  json?: unknown
  body?: string | Uint8Array
}

// Returns the response body. Reads config on every call, so tests can point it elsewhere.
async function request(method: string, path: string, options: RequestOptions = {}): Promise<string> {
  return (await requestBytes(method, path, options)).toString('utf8')
}

// Like request, without decoding: file contents may not be text.
async function requestBytes(method: string, path: string, { query, json, body }: RequestOptions = {}): Promise<Buffer> {
  const { url: baseUrl, token, requestTimeoutMs } = config.workspaceManager
  const url = new URL(path, baseUrl)
  for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value)

  let res: Response
  try {
    res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(json !== undefined && { 'Content-Type': 'application/json' }),
      },
      body: json !== undefined ? JSON.stringify(json) : (body as BodyInit | undefined),
      signal: AbortSignal.timeout(requestTimeoutMs),
    })
  } catch (err) {
    throw new WorkspaceManagerError(503, `${method} ${url.pathname}: workspace-manager unreachable`, { cause: err })
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new WorkspaceManagerError(res.status, `${method} ${url.pathname}: ${res.status} ${text.trim()}`)
  }
  try {
    return Buffer.from(await res.arrayBuffer())
  } catch (err) {
    throw new WorkspaceManagerError(503, `${method} ${url.pathname}: response cut off`, { cause: err })
  }
}

const workspacePath = (workspaceId: string) => `/workspaces/${encodeURIComponent(workspaceId)}`

// One directory level, as workspace-manager lists it.
export interface WorkspaceDirectory {
  name: string
  type: 'directory'
  children?: { name: string; type: 'file' | 'directory' | 'symlink'; size?: number }[]
}

// What GET /workspaces/{id}/status answers. "deleted" (US16): the files are
// kept, the environment isn't.
export const WORKSPACE_STATUSES = ['starting', 'running', 'stopped', 'deleted'] as const
export type WorkspaceStatus = (typeof WORKSPACE_STATUSES)[number]

export const workspaceManager = {
  // Creates and starts the workspace (Deployment, Service and volume).
  async createWorkspace(workspaceId: string, userId: string): Promise<void> {
    await request('POST', '/workspaces', { json: { workspaceID: workspaceId, userID: userId } })
  },

  // Deletes the workspace and its files. Succeeds if it's already gone.
  async deleteWorkspace(workspaceId: string): Promise<void> {
    await request('DELETE', workspacePath(workspaceId))
  },

  async getStatus(workspaceId: string): Promise<WorkspaceStatus> {
    const status = (await request('GET', `${workspacePath(workspaceId)}/status`)).trim()
    if (!(WORKSPACE_STATUSES as readonly string[]).includes(status)) {
      throw new WorkspaceManagerError(502, `GET ${workspacePath(workspaceId)}/status: unknown status ${status}`)
    }
    return status as WorkspaceStatus
  },

  // Starts the workspace; a deleted environment is created again, with the same files.
  async startWorkspace(workspaceId: string): Promise<void> {
    await request('POST', `${workspacePath(workspaceId)}/start`)
  },

  // US15. Scales the environment to zero; the files stay on their volume.
  async stopWorkspace(workspaceId: string): Promise<void> {
    await request('POST', `${workspacePath(workspaceId)}/stop`)
  },

  // US16. Deletes the environment (the pod), keeps the files. Succeeds if it's already gone.
  async deleteEnvironment(workspaceId: string): Promise<void> {
    await request('DELETE', `${workspacePath(workspaceId)}/environment`)
  },

  // Paths are relative to the workspace root ("" is the root itself). File
  // calls fail with 409 if the path exists, 404 if it (or its directory)
  // doesn't, 400 if it's the wrong kind or not valid, and 503 while the
  // workspace isn't running.
  async createFile(workspaceId: string, path: string, content: string | Uint8Array): Promise<void> {
    await request('POST', `${workspacePath(workspaceId)}/files`, { query: { path }, body: content })
  },

  // US07. The raw bytes; workspace-manager refuses files over 10 MB.
  async readFile(workspaceId: string, path: string): Promise<Buffer> {
    return requestBytes('GET', `${workspacePath(workspaceId)}/files`, { query: { path } })
  },

  // Replaces the content of a file (creates it if it's missing).
  async updateFile(workspaceId: string, path: string, content: string | Uint8Array): Promise<void> {
    await request('PUT', `${workspacePath(workspaceId)}/files`, { query: { path }, body: content })
  },

  async createDirectory(workspaceId: string, path: string): Promise<void> {
    await request('POST', `${workspacePath(workspaceId)}/directories`, { query: { path } })
  },

  async listDirectory(workspaceId: string, path: string): Promise<WorkspaceDirectory> {
    const text = await request('GET', `${workspacePath(workspaceId)}/files/list`, { query: { path } })
    return JSON.parse(text) as WorkspaceDirectory
  },

  // US09. A file or a directory with everything in it. 409 if `destination`
  // exists, 404 if `path` or the destination's directory is missing, 400 for
  // a directory into itself.
  async moveEntry(workspaceId: string, path: string, destination: string): Promise<void> {
    await request('POST', `${workspacePath(workspaceId)}/files/move`, { query: { path, destination } })
  },

  // Regular files only.
  async deleteFile(workspaceId: string, path: string): Promise<void> {
    await request('DELETE', `${workspacePath(workspaceId)}/files`, { query: { path } })
  },

  // Directories only, with everything in them.
  async deleteDirectory(workspaceId: string, path: string): Promise<void> {
    await request('DELETE', `${workspacePath(workspaceId)}/directories`, { query: { path } })
  },
}