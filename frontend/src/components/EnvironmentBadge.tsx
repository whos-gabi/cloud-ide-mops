import type { EnvironmentStatus } from '../types/environment'

// "Deleted" alone would read as if the project were gone; only its environment is.
const LABELS: Record<EnvironmentStatus, string> = {
  starting: 'Starting…',
  running: 'Running',
  stopped: 'Stopped',
  deleted: 'Environment deleted',
}

/** A project's environment status in a list; null means the server couldn't tell. */
export function EnvironmentBadge({ status }: { status: EnvironmentStatus | null }) {
  return (
    <span className="status-badge" data-status={status ?? 'unknown'}>
      {status ? LABELS[status] : 'Status unknown'}
    </span>
  )
}
