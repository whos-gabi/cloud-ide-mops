import { parseCookie } from 'cookie'
import type { IncomingMessage, Server } from 'node:http'
import type { Duplex } from 'node:stream'
import { WebSocket, WebSocketServer, type RawData } from 'ws'
import { config } from '../config/config.js'
import { HttpError } from '../errors/http-error.js'
import { projectService } from './project.service.js'
import { sessionService } from './session.service.js'

const terminalPath = /^\/api\/projects\/([^/]+)\/terminal$/

export interface TerminalProxyDependencies {
  findUser: (sessionToken: string) => Promise<{ id: string } | null>
  getOwnedProject: (userId: string, projectId: string) => Promise<{ workspaceId: string }>
}

const defaultDependencies: TerminalProxyDependencies = {
  findUser: async (sessionToken) => {
    const session = await sessionService.authenticate(sessionToken)
    return session ? { id: session.userId } : null
  },
  getOwnedProject: (userId, projectId) => projectService.getOwned(userId, projectId),
}

function rejectUpgrade(socket: Duplex, status: number, message: string): void {
  if (socket.destroyed) return
  socket.end(
    `HTTP/1.1 ${status} ${message}\r\n` +
      'Connection: close\r\n' +
      'Content-Length: 0\r\n' +
      '\r\n',
  )
}

function hasSameOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin
  const host = req.headers.host
  if (!origin || !host) return false

  try {
    const parsedOrigin = new URL(origin)
    return (
      (parsedOrigin.protocol === 'http:' || parsedOrigin.protocol === 'https:') &&
      parsedOrigin.host.toLowerCase() === host.toLowerCase()
    )
  } catch {
    return false
  }
}

async function handleUpgrade(
  req: IncomingMessage,
  socket: Duplex,
  head: Buffer,
  projectId: string,
  webSockets: WebSocketServer,
  dependencies: TerminalProxyDependencies,
): Promise<void> {
  if (!hasSameOrigin(req)) {
    rejectUpgrade(socket, 403, 'Forbidden')
    return
  }

  let sessionToken: string | undefined
  try {
    sessionToken = parseCookie(req.headers.cookie ?? '')[config.session.cookieName]
  } catch {
    rejectUpgrade(socket, 401, 'Unauthorized')
    return
  }
  if (!sessionToken) {
    rejectUpgrade(socket, 401, 'Unauthorized')
    return
  }

  const user = await dependencies.findUser(sessionToken)
  if (!user) {
    rejectUpgrade(socket, 401, 'Unauthorized')
    return
  }

  let project
  try {
    project = await dependencies.getOwnedProject(user.id, projectId)
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) {
      rejectUpgrade(socket, 404, 'Not Found')
      return
    }
    throw error
  }

  const upstreamUrl = new URL(
    `/workspaces/${encodeURIComponent(project.workspaceId)}/terminal`,
    config.workspaceManager.url,
  )
  upstreamUrl.protocol = upstreamUrl.protocol === 'https:' ? 'wss:' : 'ws:'

  const upstream = new WebSocket(upstreamUrl, {
    headers: { Authorization: `Bearer ${config.workspaceManager.token}` },
    handshakeTimeout: config.workspaceManager.requestTimeoutMs,
  })

  let pendingMessages: { data: RawData; isBinary: boolean }[] = []
  let downstream: WebSocket | undefined
  upstream.on('message', (data, isBinary) => {
    if (!downstream) {
      pendingMessages.push({ data, isBinary })
      return
    }
    if (downstream.readyState === WebSocket.OPEN) {
      downstream.send(data, { binary: isBinary })
    }
  })

  try {
    await new Promise<void>((resolve, reject) => {
      upstream.once('open', resolve)
      upstream.once('error', reject)
      upstream.once('unexpected-response', (_request, response) => {
        response.resume()
        reject(new Error(`workspace-manager rejected terminal connection (${response.statusCode})`))
      })
    })
  } catch (error) {
    upstream.terminate()
    if (error instanceof Error) {
      console.error(`workspace terminal connection failed for project ${projectId}: ${error.message}`)
    }
    rejectUpgrade(socket, 503, 'Service Unavailable')
    return
  }

  if (socket.destroyed) {
    upstream.close()
    return
  }

  webSockets.handleUpgrade(req, socket, head, (client) => {
    downstream = client
    for (const message of pendingMessages) {
      client.send(message.data, { binary: message.isBinary })
    }
    pendingMessages = []

    client.on('message', (data, isBinary) => {
      if (upstream.readyState === WebSocket.OPEN) {
        upstream.send(data, { binary: isBinary })
      }
    })

    client.on('close', () => {
      if (upstream.readyState === WebSocket.OPEN) upstream.close()
    })
    client.on('error', () => upstream.terminate())

    upstream.on('close', () => {
      if (client.readyState === WebSocket.OPEN) client.close(1000, 'Workspace terminal closed')
    })
    upstream.on('error', (error) => {
      console.error(`workspace terminal stream failed for project ${projectId}: ${error.message}`)
      if (client.readyState === WebSocket.OPEN) client.close(1011, 'Workspace terminal failed')
    })
  })
}

export function attachTerminalProxy(
  server: Server,
  dependencies: TerminalProxyDependencies = defaultDependencies,
): void {
  const webSockets = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 })

  server.on('upgrade', (req, socket, head) => {
    let url: URL
    try {
      url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`)
    } catch {
      rejectUpgrade(socket, 400, 'Bad Request')
      return
    }

    const match = terminalPath.exec(url.pathname)
    if (!match) {
      rejectUpgrade(socket, 404, 'Not Found')
      return
    }

    let projectId: string
    try {
      projectId = decodeURIComponent(match[1])
    } catch {
      rejectUpgrade(socket, 400, 'Bad Request')
      return
    }

    void handleUpgrade(req, socket, head, projectId, webSockets, dependencies).catch((error: unknown) => {
      console.error('terminal WebSocket upgrade failed:', error)
      rejectUpgrade(socket, 500, 'Internal Server Error')
    })
  })

  server.once('close', () => webSockets.close())
}
