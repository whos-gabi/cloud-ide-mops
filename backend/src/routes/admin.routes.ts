import { Router } from 'express'
import {
  deleteEnvironment,
  deleteProject,
  getUser,
  listSessions,
  listUsers,
  listWorkspaces,
  revokeSession,
  revokeShareLink,
} from '../controllers/admin.controller.js'
import { requireAdmin } from '../middleware/require-admin.js'
import { requireAuth } from '../middleware/require-auth.js'

export const adminRouter = Router()

adminRouter.use(requireAuth, requireAdmin)
adminRouter.get('/users', listUsers)
adminRouter.get('/users/:userId', getUser)
adminRouter.get('/users/:userId/sessions', listSessions)
adminRouter.delete('/users/:userId/sessions/:sessionId', revokeSession)
adminRouter.get('/users/:userId/workspaces', listWorkspaces)
adminRouter.delete('/users/:userId/workspaces/:projectId', deleteProject)
adminRouter.delete('/users/:userId/workspaces/:projectId/environment', deleteEnvironment)
adminRouter.delete('/users/:userId/workspaces/:projectId/share', revokeShareLink)
