/** Starea mediului de lucru al proiectului (podul în care rulează codul). */
export type EnvironmentStatus = 'starting' | 'running' | 'stopped' | 'deleted'

export const ENVIRONMENT_LABELS: Record<EnvironmentStatus, string> = {
  starting: 'Pornește…',
  running: 'Pornit',
  stopped: 'Oprit',
  deleted: 'Șters',
}
