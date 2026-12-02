/** Admins see the admin panel; nobody signs up as one. */
export type Role = 'user' | 'admin'

export interface UserView {
  id: string
  email: string
  role: Role
  createdAt: string
}

export interface AuthCredentials {
  email: string
  password: string
}

export interface ApiErrorPayload {
  code?: string
  message?: string
  error?: string
  /** Mesaje de eroare pe câmp, ex. { name: 'Ai deja un proiect cu acest nume.' } */
  fields?: Record<string, string>
}
