import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ApiError } from '../api/client'
import { StatusBar } from '../components/StatusBar'
import { useAuth } from '../context/AuthContext'

type FieldErrors = {
  email?: string
  password?: string
  confirmPassword?: string
}

export function RegisterPage() {
  const { register } = useAuth()
  const navigate = useNavigate()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setFieldErrors({})

    if (password.length < 8) {
      setFieldErrors({ password: 'Password must be at least 8 characters.' })
      return
    }

    if (password !== confirmPassword) {
      setFieldErrors({ confirmPassword: 'Passwords do not match.' })
      return
    }

    setSubmitting(true)
    const normalizedEmail = email.trim().toLowerCase()

    try {
      await register({ email: normalizedEmail, password })
      navigate('/login', {
        replace: true,
        state: {
          registeredEmail: normalizedEmail,
          notice: 'Account created. You can sign in now.',
        },
      })
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'EMAIL_TAKEN' || err.status === 409) {
          setFieldErrors({ email: 'An account with this email already exists.' })
        } else if (err.fields && Object.keys(err.fields).length > 0) {
          setFieldErrors({
            email: err.fields.email,
            password: err.fields.password,
          })
        } else {
          setError(err.message)
        }
      } else {
        setError('Could not reach the server.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="layout">
      <header className="brand">
        <span className="brand-badge">&lt;/&gt; Workspace</span>
        <h1>Cloud IDE</h1>
        <p className="tagline">Create an account to start coding in the cloud.</p>
      </header>

      <main className="card">
        <div className="tabs">
          <Link to="/login" className="tab">
            Sign in
          </Link>
          <span className="tab active">Sign up</span>
        </div>

        {error && <div className="alert err">{error}</div>}

        <form className="form" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="name@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value)
                if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }))
              }}
              aria-invalid={Boolean(fieldErrors.email)}
              className={fieldErrors.email ? 'input-error' : undefined}
              required
            />
            {fieldErrors.email && <span className="field-error">{fieldErrors.email}</span>}
          </div>

          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              placeholder="At least 8 characters"
              minLength={8}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value)
                if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }))
              }}
              aria-invalid={Boolean(fieldErrors.password)}
              className={fieldErrors.password ? 'input-error' : undefined}
              required
            />
            {fieldErrors.password && <span className="field-error">{fieldErrors.password}</span>}
          </div>

          <div className="field">
            <label htmlFor="confirmPassword">Confirm password</label>
            <input
              id="confirmPassword"
              type="password"
              autoComplete="new-password"
              placeholder="Repeat the password"
              minLength={8}
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value)
                if (fieldErrors.confirmPassword) {
                  setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }))
                }
              }}
              aria-invalid={Boolean(fieldErrors.confirmPassword)}
              className={fieldErrors.confirmPassword ? 'input-error' : undefined}
              required
            />
            {fieldErrors.confirmPassword && (
              <span className="field-error">{fieldErrors.confirmPassword}</span>
            )}
          </div>

          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? 'Creating account…' : 'Create account'}
          </button>
        </form>
      </main>

      <StatusBar />
    </div>
  )
}