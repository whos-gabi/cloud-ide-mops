import type { NextFunction, Request, Response } from 'express'
import { HttpError } from '../errors/http-error.js'
import { sessionService } from '../services/session.service.js'
import { readSessionToken } from '../utils/session-cookie.js'

// Put in front of any route that needs a logged-in user; sets req.user and req.sessionId.
export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  // So the browser's Back button can't show protected data after logout (US03).
  res.set('Cache-Control', 'no-store')
  const token = readSessionToken(req)
  const session = token ? await sessionService.authenticate(token) : null
  if (!session) {
    throw new HttpError(401, 'UNAUTHENTICATED', 'You need to sign in.')
  }
  req.user = session.user
  req.sessionId = session.id
  next()
}
