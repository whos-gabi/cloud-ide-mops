import express, { Router } from 'express'
import { deleteEnvironment, getEnvironment, startEnvironment, stopEnvironment } from '../controllers/environment.controller.js'
import {
  createEntry,
  deleteEntry,
  fileTooLarge,
  listFiles,
  moveEntry,
  readFileContent,
  saveFileContent,
} from '../controllers/file.controller.js'
import {
  createProject,
  deleteProject,
  getProject,
  listProjects,
  renameProject,
  revokeShareProject,
  shareProject,
} from '../controllers/project.controller.js'
import { completeCode } from '../controllers/ai.controller.js'
import { codeCompletionRateLimit } from '../middleware/code-completion-rate-limit.js'
import { requireAuth } from '../middleware/require-auth.js'
import { MAX_EDITOR_FILE_BYTES } from '../services/file.service.js'

export const projectRouter = Router()

projectRouter.use(requireAuth)
projectRouter.get('/', listProjects)
projectRouter.post('/', createProject)
projectRouter.post('/:projectId/ai/completion', codeCompletionRateLimit, completeCode)
projectRouter.get('/:projectId', getProject)
projectRouter.patch('/:projectId', renameProject)
projectRouter.delete('/:projectId', deleteProject)
projectRouter.get('/:projectId/files', listFiles)
projectRouter.post('/:projectId/files', createEntry)
projectRouter.delete('/:projectId/files', deleteEntry)
projectRouter.post('/:projectId/files/move', moveEntry)
projectRouter.get('/:projectId/files/content', readFileContent)
// Only text/plain bodies: anything else leaves req.body unset and gets a 415.
projectRouter.put(
  '/:projectId/files/content',
  express.text({ type: 'text/plain', limit: MAX_EDITOR_FILE_BYTES }),
  saveFileContent,
  fileTooLarge,
)
projectRouter.get('/:projectId/environment', getEnvironment)
projectRouter.post('/:projectId/environment/start', startEnvironment)
projectRouter.post('/:projectId/environment/stop', stopEnvironment)
projectRouter.delete('/:projectId/environment', deleteEnvironment)
projectRouter.post('/:projectId/share', shareProject)
projectRouter.delete('/:projectId/share', revokeShareProject)