import { Router } from 'express'
import { listSharedFiles, readSharedFileContent } from '../controllers/file.controller.js'
import { getHealth } from '../controllers/health.controller.js'
import { getSharedProject } from '../controllers/project.controller.js'
import { adminRouter } from './admin.routes.js'
import { authRouter } from './auth.routes.js'
import { projectRouter } from './project.routes.js'

export const apiRouter = Router()

apiRouter.get('/health', getHealth)
apiRouter.get('/shared/:token', getSharedProject)
apiRouter.get('/shared/:token/files', listSharedFiles)
apiRouter.get('/shared/:token/files/content', readSharedFileContent)
apiRouter.use('/auth', authRouter)
apiRouter.use('/projects', projectRouter)
apiRouter.use('/admin', adminRouter)