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
  err instanceof ApiError ? err.message : 'Nu s-a putut contacta serverul.'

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
    <div className={`env-bar${status === 'deleted' ? ' is-deleted' : ''}`} role="region" aria-label="Mediul de lucru">
      <span className="env-status" role="status">
        <span className="env-dot" data-status={status ?? 'unknown'} aria-hidden="true" />
        Mediu de lucru: <strong>{status ? ENVIRONMENT_LABELS[status] : '…'}</strong>
      </span>

      {status === 'deleted' && (
        <span className="env-note">
          Fișierele sunt salvate. Pornește mediul ca să lucrezi din nou: se creează unul nou.
        </span>
      )}

      {error && !status && (
        <span className="env-note is-error">
          {error}{' '}
          <button type="button" className="alert-action" onClick={onRetry}>
            Reîncearcă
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
            {busy === 'start' ? 'Se pornește…' : 'Pornește mediul'}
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
            Șterge mediul
          </button>
        )}
      </span>

      {confirming && (
        <ConfirmDialog
          title="Ștergi mediul de lucru?"
          message={
            <>
              <p>Se oprește mediul în care rulează codul și se eliberează resursele lui.</p>
              <p>
                <strong>Fișierele proiectului rămân salvate.</strong> La următoarea pornire se creează un
                mediu nou.
              </p>
            </>
          }
          confirmLabel="Șterge mediul"
          busyLabel="Se șterge…"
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
