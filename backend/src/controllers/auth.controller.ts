import type { Request, Response } from 'express'
import { authService } from '../services/auth.service.js'
import { sessionService } from '../services/session.service.js'
import { clearSessionCookie, readSessionToken, setSessionCookie } from '../utils/session-cookie.js'
import { loginSchema, registerSchema } from '../validators/auth.validator.js'
import { validate } from '../validators/validate.js'
import { toUserView } from '../views/user.view.js'

// POST /api/auth/register. Doesn't log the user in; the frontend sends them to the login page.
export async function register(req: Request, res: Response): Promise<void> {
  const input = validate(registerSchema, req.body)
  const user = await authService.register(input)
  res.status(201).json({ user: toUserView(user) })
}

// POST /api/auth/login. The User-Agent tells the admin panel which browser the session is from.
export async function login(req: Request, res: Response): Promise<void> {
  const input = validate(loginSchema, req.body)
  const { user, session } = await authService.login(input, req.get('user-agent'))
  setSessionCookie(res, session)
  res.json({ user: toUserView(user) })
}

// GET /api/auth/me (behind requireAuth)
export function me(req: Request, res: Response): void {
  res.json({ user: toUserView(req.user!) })
}

// POST /api/auth/logout. Always succeeds, even without a (valid) session.
export async function logout(req: Request, res: Response): Promise<void> {
  const token = readSessionToken(req)
  if (token) await sessionService.end(token)
  clearSessionCookie(res)
  res.status(204).end()
}
