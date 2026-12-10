import type { Request, Response } from 'express'
import { adminService } from '../services/admin.service.js'
import { listUsersQuerySchema, searchWorkspacesQuerySchema } from '../validators/admin.validator.js'
import { validate } from '../validators/validate.js'
import { toAdminSessionView, toAdminUserView } from '../views/admin.view.js'
import { toProjectListItemView } from '../views/project.view.js'

// Every route here is under /api/admin, behind requireAuth and requireAdmin.
const userId = (req: Request) => String(req.params.userId)
const projectId = (req: Request) => String(req.params.projectId)

// GET /api/admin/users?search=&page=
export async function listUsers(req: Request, res: Response): Promise<void> {
  const query = validate(listUsersQuerySchema, req.query)
  const { users, page, pageSize, total } = await adminService.listUsers(query)
  res.json({ users: users.map(({ user, counts }) => toAdminUserView(user, counts)), page, pageSize, total })
}

// GET /api/admin/users/:userId
export async function getUser(req: Request, res: Response): Promise<void> {
  const { user, counts } = await adminService.getUser(userId(req))
  res.json({ user: toAdminUserView(user, counts) })
}

// GET /api/admin/users/:userId/sessions
export async function listSessions(req: Request, res: Response): Promise<void> {
  const sessions = await adminService.listSessions(userId(req))
  res.json({ sessions: sessions.map((session) => toAdminSessionView(session, req.sessionId)) })
}

// DELETE /api/admin/users/:userId/sessions/:sessionId
export async function revokeSession(req: Request, res: Response): Promise<void> {
  await adminService.revokeSession(userId(req), String(req.params.sessionId))
  res.status(204).end()
}

// GET /api/admin/users/:userId/workspaces?search=
export async function listWorkspaces(req: Request, res: Response): Promise<void> {
  const query = validate(searchWorkspacesQuerySchema, req.query)
  const workspaces = await adminService.listWorkspaces(userId(req), query)
  res.json({ workspaces: workspaces.map(({ project, status }) => toProjectListItemView(project, status)) })
}

// DELETE /api/admin/users/:userId/workspaces/:projectId/environment. The files stay.
export async function deleteEnvironment(req: Request, res: Response): Promise<void> {
  await adminService.deleteEnvironment(userId(req), projectId(req))
  res.status(204).end()
}

// DELETE /api/admin/users/:userId/workspaces/:projectId/share. The link stops working, the project stays.
export async function revokeShareLink(req: Request, res: Response): Promise<void> {
  await adminService.revokeShareLink(userId(req), projectId(req))
  res.status(204).end()
}

// DELETE /api/admin/users/:userId/workspaces/:projectId. The project, its files and its environment.
export async function deleteProject(req: Request, res: Response): Promise<void> {
  await adminService.deleteProject(userId(req), projectId(req))
  res.status(204).end()
}
