import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import { useCallback, useEffect, useRef, useState } from 'react'
import '@xterm/xterm/css/xterm.css'

type ConnectionState = 'connecting' | 'connected' | 'disconnected'

interface TerminalSession {
  id: number
  connectionState: ConnectionState
  initialCommand?: string
}

export interface TerminalRunRequest {
  id: number
  command: string
}

interface TerminalPanelProps {
  projectId: string
  runRequest: TerminalRunRequest | null
  onRunRequestHandled: (id: number) => void
  onClose: () => void
  // Called once a command typed in a terminal has finished printing, so the
  // explorer can show files the command created or deleted (issue #32).
  onCommandSettled?: () => void
}

export function TerminalPanel({
  projectId,
  runRequest,
  onRunRequestHandled,
  onClose,
  onCommandSettled,
}: TerminalPanelProps) {
  const [sessions, setSessions] = useState<TerminalSession[]>(() => [
    { id: 1, connectionState: 'connecting', initialCommand: runRequest?.command },
  ])
  const [activeId, setActiveId] = useState(1)
  const nextId = useRef(2)
  const initializedRequestId = useRef(runRequest?.id ?? null)
  const handledRequestId = useRef(runRequest?.id ?? 0)

  useEffect(() => {
    if (!runRequest) return

    if (initializedRequestId.current === runRequest.id) {
      initializedRequestId.current = null
    } else if (runRequest.id > handledRequestId.current) {
      handledRequestId.current = runRequest.id
      const id = nextId.current++
      setSessions((current) => [
        ...current,
        { id, connectionState: 'connecting', initialCommand: runRequest.command },
      ])
      setActiveId(id)
    } else {
      return
    }

    onRunRequestHandled(runRequest.id)
  }, [runRequest, onRunRequestHandled])

  const updateConnectionState = useCallback((id: number, connectionState: ConnectionState) => {
    setSessions((current) =>
      current.map((session) => (session.id === id ? { ...session, connectionState } : session)),
    )
  }, [])

  const addSession = () => {
    const id = nextId.current++
    setSessions((current) => [...current, { id, connectionState: 'connecting' }])
    setActiveId(id)
  }

  const closeSession = (id: number) => {
    const index = sessions.findIndex((session) => session.id === id)
    const remaining = sessions.filter((session) => session.id !== id)
    if (remaining.length === 0) {
      onClose()
      return
    }

    setSessions(remaining)
    if (activeId === id) setActiveId(remaining[Math.max(0, index - 1)].id)
  }

  const activeSession = sessions.find((session) => session.id === activeId)

  return (
    <section className="terminal-panel" aria-label="Terminals">
      <header className="terminal-header">
        <div className="terminal-tabs" role="tablist" aria-label="Terminal tabs">
          {sessions.map((session) => (
            <div className={`terminal-tab${session.id === activeId ? ' is-active' : ''}`} key={session.id}>
              <button
                type="button"
                className="terminal-tab-select"
                role="tab"
                aria-selected={session.id === activeId}
                aria-controls={`terminal-session-${session.id}`}
                onClick={() => setActiveId(session.id)}
              >
                Terminal {session.id}
              </button>
              <button
                type="button"
                className="terminal-tab-close"
                onClick={() => closeSession(session.id)}
                aria-label={`Close Terminal ${session.id}`}
                title="Close terminal"
              >
                ×
              </button>
            </div>
          ))}
        </div>
        <span className={`terminal-connection is-${activeSession?.connectionState}`} role="status">
          {activeSession?.connectionState}
        </span>
        <button type="button" className="terminal-add" onClick={addSession} aria-label="New terminal" title="New terminal">
          +
        </button>
        <button type="button" className="terminal-close" onClick={onClose} aria-label="Close terminals" title="Close terminals">
          ×
        </button>
      </header>
      {sessions.map((session) => (
        <TerminalSession
          key={session.id}
          id={session.id}
          projectId={projectId}
          active={session.id === activeId}
          initialCommand={session.initialCommand}
          onConnectionStateChange={updateConnectionState}
          onCommandSettled={onCommandSettled}
        />
      ))}
    </section>
  )
}

interface TerminalSessionProps {
  id: number
  projectId: string
  active: boolean
  initialCommand?: string
  onConnectionStateChange: (id: number, state: ConnectionState) => void
  onCommandSettled?: () => void
}

// How long the output must stay quiet after Enter before a command counts as done.
const COMMAND_SETTLE_MS = 500

function TerminalSession({
  id,
  projectId,
  active,
  initialCommand,
  onConnectionStateChange,
  onCommandSettled,
}: TerminalSessionProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  // The latest callback, without reconnecting the terminal when it changes.
  const onCommandSettledRef = useRef(onCommandSettled)
  useEffect(() => {
    onCommandSettledRef.current = onCommandSettled
  }, [onCommandSettled])
  const activeRef = useRef(active)
  const fitAddonRef = useRef<FitAddon | null>(null)
  const reportConnectionState = useCallback(
    (state: ConnectionState) => onConnectionStateChange(id, state),
    [id, onConnectionStateChange],
  )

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
    fitAddonRef.current = fitAddon
    terminal.loadAddon(fitAddon)
    terminal.open(host)
    terminal.write('Connecting to workspace terminal...\r\n')

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const socket = new WebSocket(
      `${protocol}//${window.location.host}/api/projects/${encodeURIComponent(projectId)}/terminal`,
    )
    socket.binaryType = 'arraybuffer'

    const resizeObserver = new ResizeObserver(() => {
      if (activeRef.current) fitAddon.fit()
    })
    resizeObserver.observe(host)

    // After Enter, wait for the command's output to go quiet, then report it.
    let commandPending = initialCommand !== undefined
    let settleTimer: ReturnType<typeof setTimeout> | null = null
    const settleSoon = () => {
      if (!commandPending) return
      if (settleTimer) clearTimeout(settleTimer)
      settleTimer = setTimeout(() => {
        settleTimer = null
        commandPending = false
        onCommandSettledRef.current?.()
      }, COMMAND_SETTLE_MS)
    }

    const input = terminal.onData((data) => {
      if (socket.readyState !== WebSocket.OPEN) return
      socket.send(data)
      if (data.includes('\r')) {
        commandPending = true
        settleSoon()
      }
    })

    socket.addEventListener('open', () => {
      if (disposed) return
      reportConnectionState('connected')
      if (activeRef.current) {
        fitAddon.fit()
        terminal.focus()
      }
      if (initialCommand) socket.send(`${initialCommand}\r`)
    })
    socket.addEventListener('message', (event: MessageEvent<string | ArrayBuffer | Blob>) => {
      if (disposed) return
      settleSoon()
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
      reportConnectionState('disconnected')
      terminal.writeln('\r\n[Terminal disconnected]')
    })

    return () => {
      disposed = true
      if (settleTimer) clearTimeout(settleTimer)
      resizeObserver.disconnect()
      input.dispose()
      fitAddonRef.current = null
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) {
        socket.close()
      }
      terminal.dispose()
    }
  }, [initialCommand, projectId, reportConnectionState])

  useEffect(() => {
    activeRef.current = active
    if (!active) return
    const frame = requestAnimationFrame(() => fitAddonRef.current?.fit())
    return () => cancelAnimationFrame(frame)
  }, [active])

  return (
    <div
      id={`terminal-session-${id}`}
      className="terminal-session"
      role="tabpanel"
      aria-label={`Terminal ${id}`}
      hidden={!active}
    >
      <div className="terminal-xterm" ref={hostRef} />
    </div>
  )
}
