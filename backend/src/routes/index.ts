import { Router } from 'express'
import { listSharedFiles, readSharedFileContent } from '../controllers/file.controller.js'
import { getHealth } from '../controllers/health.controller.js'
import { copySharedProject, getSharedProject } from '../controllers/project.controller.js'
import { adminRouter } from './admin.routes.js'
import { authRouter } from './auth.routes.js'
import { projectRouter } from './project.routes.js'
import { requireAuth } from '../middleware/require-auth.js'

export const apiRouter = Router()

apiRouter.get('/health', getHealth)
apiRouter.get('/shared/:token', getSharedProject)
apiRouter.get('/shared/:token/files', listSharedFiles)
apiRouter.get('/shared/:token/files/content', readSharedFileContent)
apiRouter.use('/auth', authRouter)
apiRouter.use('/projects', projectRouter)
apiRouter.use('/admin', adminRouter)
apiRouter.post('/shared/:token/copy', requireAuth, copySharedProject)