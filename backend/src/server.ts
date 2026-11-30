import { createServer } from 'node:http'
import { createApp } from './app.js'
import { attachTerminalProxy } from './services/terminal-proxy.js'

export function createBackendServer() {
  const server = createServer(createApp())
  attachTerminalProxy(server)
  return server
}
