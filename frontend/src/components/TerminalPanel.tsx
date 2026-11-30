import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import { useEffect, useRef, useState } from 'react'
import '@xterm/xterm/css/xterm.css'

type ConnectionState = 'connecting' | 'connected' | 'disconnected'

interface TerminalPanelProps {
  projectId: string
  onClose: () => void
}

export function TerminalPanel({ projectId, onClose }: TerminalPanelProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting')

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    const terminal = new Terminal({
      cursorBlink: true,
      fontFamily: "'JetBrains Mono', 'Fira Code', ui-monospace, monospace",
      fontSize: 13,
      theme: {
        background: '#1e1e1e',
        foreground: '#cccccc',
        cursor: '#cccccc',
      },
    })
    const fitAddon = new FitAddon()
    let disposed = false
    terminal.loadAddon(fitAddon)
    terminal.open(host)
    terminal.write('Connecting to workspace terminal...\r\n')

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const socket = new WebSocket(
      `${protocol}//${window.location.host}/api/projects/${encodeURIComponent(projectId)}/terminal`,
    )
    socket.binaryType = 'arraybuffer'

    const resizeObserver = new ResizeObserver(() => fitAddon.fit())
    resizeObserver.observe(host)

    const input = terminal.onData((data) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(data)
    })

    socket.addEventListener('open', () => {
      if (disposed) return
      setConnectionState('connected')
      fitAddon.fit()
      terminal.focus()
    })
    socket.addEventListener('message', (event: MessageEvent<string | ArrayBuffer | Blob>) => {
      if (disposed) return
      if (typeof event.data === 'string') {
        terminal.write(event.data)
      } else if (event.data instanceof ArrayBuffer) {
        terminal.write(new Uint8Array(event.data))
      } else {
        void event.data.arrayBuffer().then((data) => terminal.write(new Uint8Array(data)))
      }
    })
    socket.addEventListener('error', () => {
      if (disposed) return
      terminal.writeln('\r\n[Terminal connection error]')
    })
    socket.addEventListener('close', () => {
      if (disposed) return
      setConnectionState('disconnected')
      terminal.writeln('\r\n[Terminal disconnected]')
    })

    return () => {
      disposed = true
      resizeObserver.disconnect()
      input.dispose()
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
        socket.close()
      }
      terminal.dispose()
    }
  }, [projectId])

  return (
    <section className="terminal-panel" aria-label="Terminal">
      <header className="terminal-header">
        <span className="terminal-title">Terminal</span>
        <span className={`terminal-connection is-${connectionState}`} role="status">
          {connectionState}
        </span>
        <button type="button" className="terminal-close" onClick={onClose} aria-label="Close terminal">
          ×
        </button>
      </header>
      <div className="terminal-xterm" ref={hostRef} />
    </section>
  )
}
