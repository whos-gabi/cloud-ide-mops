import { CreateProjectForm, PROJECT_NAME_INPUT_ID } from '../components/CreateProjectForm'
import { ProjectList } from '../components/ProjectList'
import { StatusBar } from '../components/StatusBar'
import { useAuth } from '../context/AuthContext'
import { useProjects } from '../hooks/useProjects'

// Duce utilizatorul la formularul de creare și pune cursorul pe nume.
function goToCreateForm() {
  const input = document.getElementById(PROJECT_NAME_INPUT_ID)
  input?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  input?.focus({ preventScroll: true })
}

export function DashboardPage() {
  const { user } = useAuth()
  const {
    projects,
    status,
    error,
    recentId,
    reload,
    addProject,
    updateProject,
    replaceProject,
    removeProject,
  } = useProjects()

  if (!user) return null

  return (
    <div className="layout layout-wide">
      <header className="brand">
        <h1>Cloud IDE</h1>
        <p className="tagline">Welcome back to your workspace.</p>
      </header>

      <main className="card">
        <div className="profile-header">
          <div className="avatar">{user.email.slice(0, 2)}</div>
          <div>
            <div className="profile-title">{user.email}</div>
            <div className="profile-subtitle">● Signed in</div>
          </div>
        </div>

        <div className="meta-list">
          <div className="meta-item">
            <span className="meta-label">User ID</span>
            <span className="meta-value">
              {user.id.slice(0, 8)}...{user.id.slice(-4)}
            </span>
          </div>
          <div className="meta-item">
            <span className="meta-label">Member since</span>
            <span className="meta-value">
              {new Date(user.createdAt).toLocaleDateString('en-GB')}
            </span>
          </div>
        </div>
      </main>

      <ProjectList
        projects={projects}
        status={status}
        error={error}
        recentId={recentId}
        onRetry={reload}
        onCreateClick={goToCreateForm}
        onRenamed={updateProject}
        onShared={replaceProject}
        onDeleted={removeProject}
      />

      <CreateProjectForm onCreated={addProject} />

      <StatusBar />
    </div>
  )
}
