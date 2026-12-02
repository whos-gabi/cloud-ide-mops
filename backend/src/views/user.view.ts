import type { Role, User } from '../models/user.model.js'

// What the API returns for a user; never includes the password hash.
// `role` lets the frontend show the admin panel link.
export interface UserView {
  id: string
  email: string
  role: Role
  createdAt: string
}

export function toUserView(user: User): UserView {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt.toISOString(),
  }
}
