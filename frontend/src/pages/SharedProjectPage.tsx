import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ApiError } from '../api/client'
import { projectsApi } from '../api/projects.api'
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
    <main className="page-container">
      <section className="card" aria-labelledby="shared-project-title">
        <div className="card-header">
          <h1 id="shared-project-title" className="card-title">
            {project ? project.name : 'Shared project'}
          </h1>
          {project && (
            <span className="lang-badge" data-language={project.language}>
              {language?.label ?? project.language}
            </span>
          )}
        </div>

        {loading && (
          <div className="loading-state" role="status">
            <span className="spinner" aria-hidden="true" />
            Loading shared project…
          </div>
        )}

        {!loading && error && (
          <div className="alert err" role="alert">
            {error}
          </div>
        )}

        {!loading && project && (
          <div className="project-details">
            <p className="project-meta">
              Read-only view · Last updated{' '}
              <time dateTime={project.updatedAt}>{formatDateTime(project.updatedAt)}</time>
            </p>
          </div>
        )}

        <div className="card-actions">
          <Link to="/dashboard" className="btn-secondary">
            Go to Dashboard
          </Link>
        </div>
      </section>
    </main>
  )
}