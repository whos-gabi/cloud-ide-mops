import type { User } from '../models/user.model.js'

declare global {
  namespace Express {
    interface Request {
      // Set by requireAuth.
      user?: User
      sessionId?: string
    }
  }
}

export {}
