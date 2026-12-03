import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer, type Server } from 'node:http'
import { connect, type AddressInfo, type Socket } from 'node:net'
import type { Duplex } from 'node:stream'
import { after, before, describe, it } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { WebSocket, WebSocketServer } from 'ws'
import { config } from '../src/config/config.js'
import { HttpError } from '../src/errors/http-error.js'
import { attachTerminalProxy } from '../src/services/terminal-proxy.js'

const TOKEN = 'terminal-proxy-test-token'
const originalWorkspaceManager = { ...config.workspaceManager }
const upstreamPaths: string[] = []
const upstreamTokens: string[] = []
let backendServer: Server
let backendUrl: string
let terminalServer: Server
let terminalWss: WebSocketServer
let lastUpgradeSocket: Duplex | undefined
let floodClient: WebSocket | undefined
let floodSent = 0

const MB = 1024 * 1024
const FLOOD_CHUNK = Buffer.alloc(64 * 1024, 'y')

// The workspace side of `yes`: sends output as fast as the backend takes it.
function flood(client: WebSocket): void {
  while (client.readyState === WebSocket.OPEN && client.bufferedAmount < MB) {
    client.send(FLOOD_CHUNK)
    floodSent += FLOOD_CHUNK.length
  }
  if (client.readyState === WebSocket.OPEN) setTimeout(() => flood(client), 5)
}

// Sends the WebSocket handshake by hand and never reads the response.
function rawTerminalRequest(projectId: string, cookie: string): Socket {
  const { host, port } = new URL(backendUrl)
  const socket = connect(Number(port), '127.0.0.1')
  socket.on('error', () => {})
  socket.write(
    `GET /api/projects/${projectId}/terminal HTTP/1.1\r\nHost: ${host}\r\nOrigin: ${backendUrl}\r\n` +
      `Cookie: ${cookie}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n` +
      'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n',
  )
  return socket
}

function openTerminal(
  projectId: string,
  cookie?: string,
  origin = backendUrl,
): WebSocket {
  return new WebSocket(`${backendUrl.replace(/^http/, 'ws')}/api/projects/${projectId}/terminal`, {
    headers: {
      ...(cookie && { Cookie: cookie }),
      ...(origin && { Origin: origin }),
    },
  })
}

function rejectedStatus(socket: WebSocket): Promise<number> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      socket.off('unexpected-response', onResponse)
      socket.off('open', onOpen)
      socket.off('error', onError)
    }
    const onResponse = (_request: unknown, response: import('node:http').IncomingMessage) => {
      cleanup()
      response.resume()
      resolve(response.statusCode ?? 0)
    }
    const onOpen = () => {
      cleanup()
      socket.close()
      reject(new Error('expected WebSocket handshake to be rejected'))
    }
    const onError = (error: Error) => {
      cleanup()
      reject(error)
    }
    socket.once('unexpected-response', onResponse)
    socket.once('open', onOpen)
    socket.once('error', onError)
  })
}

before(async () => {
  terminalServer = createServer()
  terminalWss = new WebSocketServer({ noServer: true })
  terminalServer.on('upgrade', (request, socket, head) => {
    upstreamPaths.push(request.url ?? '')
    upstreamTokens.push(request.headers.authorization ?? '')
    terminalWss.handleUpgrade(request, socket, head, (client) => {
      if (request.url === '/workspaces/ws-flood/terminal') {
        floodClient = client
        flood(client)
        return
      }
      client.on('message', (data, isBinary) => client.send(data, { binary: isBinary }))
    })
  })
  await new Promise<void>((resolve) => terminalServer.listen(0, '127.0.0.1', resolve))
  const terminalPort = (terminalServer.address() as AddressInfo).port

  backendServer = createServer()
  const dependencies = {
    findUser: async (sessionToken: string) => {
      if (sessionToken === 'owner-session') return { id: 'owner-id' }
      if (sessionToken === 'other-session') return { id: 'other-id' }
      if (sessionToken === 'slow-session') await delay(200)
      return null
    },
    getOwnedProject: async (userId: string, projectId: string) => {
      if (userId === 'owner-id' && projectId === 'project-1') {
        return { workspaceId: 'ws-project-1' }
      }
      if (userId === 'owner-id' && projectId === 'project-flood') {
        return { workspaceId: 'ws-flood' }
      }
      throw new HttpError(404, 'PROJECT_NOT_FOUND', 'Project not found.')
    },
  }
  backendServer.on('upgrade', (_request, socket) => (lastUpgradeSocket = socket))
  Object.assign(config.workspaceManager, {
    url: `http://127.0.0.1:${terminalPort}`,
    token: TOKEN,
  })
  attachTerminalProxy(backendServer, dependencies)

  await new Promise<void>((resolve) => backendServer.listen(0, '127.0.0.1', resolve))
  backendUrl = `http://127.0.0.1:${(backendServer.address() as AddressInfo).port}`
})

after(async () => {
  Object.assign(config.workspaceManager, originalWorkspaceManager)
  await new Promise<void>((resolve) => backendServer.close(() => resolve()))
  await new Promise<void>((resolve) => terminalWss.close(() => terminalServer.close(() => resolve())))
})

describe('project terminal WebSocket proxy', () => {
  it('authenticates, checks ownership, and proxies the workspace-manager token', async () => {
    assert.equal(await rejectedStatus(openTerminal('project-1')), 401)
    assert.equal(await rejectedStatus(openTerminal('project-1', 'sid=invalid-session')), 401)
    assert.equal(await rejectedStatus(openTerminal('project-1', 'sid=other-session')), 404)
    assert.equal(
      await rejectedStatus(openTerminal('project-1', 'sid=owner-session', 'https://attacker.example')),
      403,
    )

    const client = openTerminal('project-1', 'sid=owner-session')
    await once(client, 'open')
    const echoed = once(client, 'message')
    client.send('echo test\r')
    const [data] = await echoed
    assert.equal(data.toString(), 'echo test\r')
    client.close()
    await once(client, 'close')

    assert.deepEqual(upstreamPaths, ['/workspaces/ws-project-1/terminal'])
    assert.deepEqual(upstreamTokens, [`Bearer ${TOKEN}`])
  })

  it('keeps running when a client resets the connection during the checks', async () => {
    const socket = rawTerminalRequest('project-1', 'sid=slow-session')
    await delay(50)
    socket.resetAndDestroy()
    await delay(300) // the session check ends after the reset

    const client = openTerminal('project-1', 'sid=owner-session')
    await once(client, 'open')
    client.close()
    await once(client, 'close')
  })

  it('stops reading from the workspace while the browser is not reading', async () => {
    const socket = rawTerminalRequest('project-flood', 'sid=owner-session')
    while (!floodClient) await delay(10)
    await delay(500)
    const sent = floodSent
    await delay(200)

    const queued = lastUpgradeSocket?.writableLength ?? 0
    assert.ok(queued < 2 * MB, `${queued} bytes queued for the browser`)
    assert.equal(floodSent, sent, 'the workspace should be waiting')

    socket.destroy()
    if (floodClient.readyState !== WebSocket.CLOSED) await once(floodClient, 'close')
  })
})
