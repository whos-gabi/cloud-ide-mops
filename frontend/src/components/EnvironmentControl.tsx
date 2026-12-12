import { useState } from 'react'
import { ApiError } from '../api/client'
import { ENVIRONMENT_LABELS, type EnvironmentStatus } from '../types/environment'
import { ConfirmDialog } from './ConfirmDialog'
import { ContextMenu, type ContextMenuItem } from './ContextMenu'
import { ServerIcon } from './icons'

export interface EnvironmentControls {
  status: EnvironmentStatus | null
  error: string | null
  refresh: () => void
  start: () => Promise<void>
  stop: () => Promise<void>
  remove: () => Promise<void>
}

const errorMessage = (err: unknown) =>
  err instanceof ApiError ? err.message : 'Could not reach the server.'

/** Start, with its own busy state and error, shared by the status bar and the notice. */
function useStart(environment: EnvironmentControls) {
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState<string | null>(null)
  const start = async () => {
    setStarting(true)
    setStartError(null)
    try {
      await environment.start()
    } catch (err) {
      setStartError(errorMessage(err))
    } finally {
      setStarting(false)
    }
  }
  return { starting, startError, start }
}

/**
 * The environment's status in the status bar (US14–US16). A click opens a menu
 * to start, stop or delete it. Project files live on a separate volume and stay.
 */
export function EnvironmentStatusItem({ environment }: { environment: EnvironmentControls }) {
  const { status, error } = environment
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const { starting, startError, start } = useStart(environment)
  const [stopping, setStopping] = useState(false)
  const [stopError, setStopError] = useState<string | null>(null)

  // US15: the pod stops, the files stay; programs and terminals end with it.
  const stop = async () => {
    setStopping(true)
    setStopError(null)
    try {
      await environment.stop()
    } catch (err) {
      setStopError(errorMessage(err))
    } finally {
      setStopping(false)
    }
  }

  const label = stopping ? 'Stopping…' : starting ? 'Starting…' : status ? ENVIRONMENT_LABELS[status] : error ? 'Unavailable' : '…'
  const canStart = status === 'deleted' || status === 'stopped'

  const items: ContextMenuItem[] = [
    { label: 'Start Environment', disabled: !canStart || starting || stopping, onSelect: () => void start() },
    {
      label: 'Stop Environment',
      disabled: (status !== 'running' && status !== 'starting') || starting || stopping,
      onSelect: () => void stop(),
    },
    { label: 'Refresh Status', onSelect: environment.refresh },
    { separator: true },
    {
      label: 'Delete Environment…',
      danger: true,
      disabled: status === null || status === 'deleted',
      onSelect: () => {
        setDeleteError(null)
        setConfirming(true)
      },
    },
  ]

  const confirmDelete = async () => {
    setDeleting(true)
    setDeleteError(null)
    try {
      await environment.remove()
      setConfirming(false)
    } catch (err) {
      setDeleteError(errorMessage(err))
    } finally {
      setDeleting(false)
    }
  }

  const problem = startError ?? stopError ?? (!status ? error : null)

  return (
    <>
      <button
        type="button"
        className={`statusbar-item env-item${problem ? ' is-error' : ''}`}
        data-status={status ?? 'unknown'}
        title={problem ?? 'Environment: click for actions'}
        aria-haspopup="menu"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          setMenu({ x: rect.left, y: rect.top - 4 })
        }}
      >
        <ServerIcon />
        <span className="env-dot" aria-hidden="true" />
        <span>{problem ? 'Environment error' : `Environment: ${label}`}</span>
      </button>

      {menu && <ContextMenu x={menu.x} y={menu.y} placement="above" items={items} onClose={() => setMenu(null)} />}

      {confirming && (
        <ConfirmDialog
          title="Delete the environment?"
          message={
            <>
              <p>This stops the environment your code runs in and frees its resources.</p>
              <p>
                <strong>Your project files are kept.</strong> A new environment is created the next time you
                start it.
              </p>
            </>
          }
          confirmLabel="Delete environment"
          busyLabel="Deleting…"
          busy={deleting}
          error={deleteError}
          onConfirm={() => void confirmDelete()}
          onCancel={() => {
            setConfirming(false)
            setDeleteError(null)
          }}
        />
      )}
    </>
  )
}

/** Shown above the editor only while there is no environment to work in. */
export function EnvironmentNotice({ environment }: { environment: EnvironmentControls }) {
  const { status } = environment
  const { starting, startError, start } = useStart(environment)
  if (status !== 'deleted' && status !== 'stopped') return null

  return (
    <div className="env-notice" role="status">
      <span>
        {status === 'deleted' ? 'The environment was deleted.' : 'The environment is stopped.'} Your files are
        safe; start it to keep working.
      </span>
      {startError && <span className="env-notice-error">{startError}</span>}
      <button type="button" className="btn-primary btn-compact" onClick={() => void start()} disabled={starting}>
        {starting ? 'Starting…' : 'Start environment'}
      </button>
    </div>
  )
}
