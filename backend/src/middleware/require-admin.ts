import type { NextFunction, Request, Response } from 'express'
import { HttpError } from '../errors/http-error.js'

// Put after requireAuth. requireAuth loads the user on every request, so a
// role that's taken away applies right away, without logging out.
export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (req.user?.role !== 'admin') {
    throw new HttpError(403, 'FORBIDDEN', 'Only admins can do this.')
  }
  next()
}
