import { useState } from 'react'
import { ApiError } from '../api/client'
import { ENVIRONMENT_LABELS, type EnvironmentStatus } from '../types/environment'
import { ConfirmDialog } from './ConfirmDialog'

interface EnvironmentBarProps {
  status: EnvironmentStatus | null
  error: string | null
  onRetry: () => void
  onStart: () => Promise<void>
  onDelete: () => Promise<void>
}

const errorMessage = (err: unknown) =>
  err instanceof ApiError ? err.message : 'Could not reach the server.'

/**
 * Starea mediului de lucru și ștergerea lui (US16). Fișierele proiectului sunt
 * pe un volum separat și rămân; la următoarea pornire se creează un mediu nou.
 */
export function EnvironmentBar({ status, error, onRetry, onStart, onDelete }: EnvironmentBarProps) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState<'start' | 'delete' | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const start = async () => {
    setBusy('start')
    setActionError(null)
    try {
      await onStart()
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setBusy(null)
    }
  }

  const confirmDelete = async () => {
    setBusy('delete')
    setActionError(null)
    try {
      await onDelete()
      setConfirming(false)
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setBusy(null)
    }
  }

  const canStart = status === 'deleted' || status === 'stopped'

  return (
    <div className={`env-bar${status === 'deleted' ? ' is-deleted' : ''}`} role="region" aria-label="Environment">
      <span className="env-status" role="status">
        <span className="env-dot" data-status={status ?? 'unknown'} aria-hidden="true" />
        Environment: <strong>{status ? ENVIRONMENT_LABELS[status] : '…'}</strong>
      </span>

      {status === 'deleted' && (
        <span className="env-note">
          Your files are safe. Start the environment to keep working: a new one is created.
        </span>
      )}

      {error && !status && (
        <span className="env-note is-error">
          {error}{' '}
          <button type="button" className="alert-action" onClick={onRetry}>
            Retry
          </button>
        </span>
      )}

      {!confirming && actionError && (
        <span className="env-note is-error" role="alert">
          {actionError}
        </span>
      )}

      <span className="env-actions">
        {canStart && (
          <button type="button" className="btn-primary btn-env" onClick={() => void start()} disabled={busy !== null}>
            {busy === 'start' ? 'Starting…' : 'Start environment'}
          </button>
        )}
        {status !== null && status !== 'deleted' && (
          <button
            type="button"
            className="btn-danger btn-compact"
            onClick={() => {
              setActionError(null)
              setConfirming(true)
            }}
            disabled={busy !== null}
          >
            Delete environment
          </button>
        )}
      </span>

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
          busy={busy === 'delete'}
          error={actionError}
          onConfirm={() => void confirmDelete()}
          onCancel={() => {
            setConfirming(false)
            setActionError(null)
          }}
        />
      )}
    </div>
  )
}
