import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { projectsApi } from '../api/projects.api'
import { useAuth } from '../context/AuthContext'
import { findLanguage, type Project } from '../types/project'

type SharedProject = Omit<Project, 'shareToken' | 'status'>

const dateTimeFormat = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
})

function formatDateTime(iso: string) {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : dateTimeFormat.format(date)
}

export function SharedProjectPage() {
  const { token } = useParams<{ token: string }>()
  const { user } = useAuth()
  const [project, setProject] = useState<SharedProject | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    if (!token) {
      setError('Invalid share link.')
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    projectsApi
      .getShared(token)
      .then(({ project: loaded }) => {
        if (!active) return
        setProject(loaded)
      })
      .catch((err: unknown) => {
        if (!active) return
        if (err instanceof ApiError && err.status === 404) {
          setError('This share link has been revoked or is no longer available.')
        } else {
          setError(err instanceof ApiError ? err.message : 'Could not load shared project.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [token])

  const language = project ? findLanguage(project.language) : undefined

  return (
    <div className="layout layout-message">
      <main className="card">
        {loading && (
          <div className="loading-state" role="status">
            <span className="spinner" aria-hidden="true" />
            Loading shared project…
          </div>
        )}

        {!loading && error && (
          <>
            <h1 className="card-title">Link not available.</h1>
            <p className="card-subtitle" role="alert">
              {error}
            </p>
          </>
        )}

        {!loading && project && (
          <>
            <div className="shared-title">
              <h1 className="card-title">{project.name}</h1>
              <span className="lang-badge" data-language={project.language}>
                {language?.label ?? project.language}
              </span>
            </div>
            <p className="card-subtitle">
              Read-only view · Last updated{' '}
              <time dateTime={project.updatedAt}>{formatDateTime(project.updatedAt)}</time>
            </p>
          </>
        )}

        {/* Linkul e public: cine nu e logat ajunge la autentificare, nu la dashboard. */}
        <Link to={user ? '/dashboard' : '/login'} className="btn-primary btn-link">
          {user ? 'Back to my projects' : 'Sign in'}
        </Link>
      </main>
    </div>
  )
}