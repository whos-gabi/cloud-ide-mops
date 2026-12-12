import type { ErrorRequestHandler, Request, Response } from 'express'
import { environmentService } from '../services/environment.service.js'
import { fileService } from '../services/file.service.js'
import { projectService } from '../services/project.service.js'
import { HttpError } from '../errors/http-error.js'
import {
  createEntrySchema,
  deleteEntryQuerySchema,
  fileContentQuerySchema,
  listFilesQuerySchema,
  moveEntrySchema,
} from '../validators/file.validator.js'
import { validate } from '../validators/validate.js'

// Every route here is under /api/projects/:projectId, behind requireAuth.
const ownedProject = (req: Request) => projectService.getOwned(req.user!.id, String(req.params.projectId))

// Public routes under /api/shared/:token (US21 / RF11).
const sharedProject = (req: Request) => projectService.getByShareToken(String(req.params.token))

async function withRunningWorkspace<T>(project: Awaited<ReturnType<typeof sharedProject>>, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (err) {
    if (err instanceof HttpError && err.code === 'WORKSPACE_UNAVAILABLE') {
      await environmentService.ensureRunning(project)
      return fn()
    }
    throw err
  }
}

// GET /api/projects/:projectId/files?path=
export async function listFiles(req: Request, res: Response): Promise<void> {
  const project = await ownedProject(req)
  const { path } = validate(listFilesQuerySchema, req.query)
  res.json({ path, entries: await fileService.list(project, path) })
}

// POST /api/projects/:projectId/files
export async function createEntry(req: Request, res: Response): Promise<void> {
  const project = await ownedProject(req)
  const input = validate(createEntrySchema, req.body)
  res.status(201).json({ entry: await fileService.create(project, input) })
}

// POST /api/projects/:projectId/files/move, { path, parent, name }. US09:
// rename (same parent) and move (another parent).
export async function moveEntry(req: Request, res: Response): Promise<void> {
  const project = await ownedProject(req)
  const input = validate(moveEntrySchema, req.body)
  res.json({ entry: await fileService.move(project, input) })
}

// DELETE /api/projects/:projectId/files?path=&type=
export async function deleteEntry(req: Request, res: Response): Promise<void> {
  const project = await ownedProject(req)
  const input = validate(deleteEntryQuerySchema, req.query)
  await fileService.delete(project, input)
  res.status(204).end()
}

// GET /api/projects/:projectId/files/content?path=. US07: the editor opens a file.
export async function readFileContent(req: Request, res: Response): Promise<void> {
  const project = await ownedProject(req)
  const { path } = validate(fileContentQuerySchema, req.query)
  res.json({ path, content: await fileService.read(project, path) })
}

// GET /api/shared/:token/files?path=. US21: read-only file tree for visitors.
export async function listSharedFiles(req: Request, res: Response): Promise<void> {
  const project = await sharedProject(req)
  const { path } = validate(listFilesQuerySchema, req.query)
  const entries = await withRunningWorkspace(project, () => fileService.list(project, path))
  res.json({ path, entries })
}

// GET /api/shared/:token/files/content?path=. US21: read-only file content for visitors.
export async function readSharedFileContent(req: Request, res: Response): Promise<void> {
  const project = await sharedProject(req)
  const { path } = validate(fileContentQuerySchema, req.query)
  const content = await withRunningWorkspace(project, () => fileService.read(project, path))
  res.json({ path, content })
}

// PUT /api/projects/:projectId/files/content?path=, with the new content as
// the text/plain body (so the JSON body limit doesn't apply).
export async function saveFileContent(req: Request, res: Response): Promise<void> {
  const project = await ownedProject(req)
  const { path } = validate(fileContentQuerySchema, req.query)
  if (typeof req.body !== 'string') {
    throw new HttpError(415, 'TEXT_BODY_REQUIRED', 'File content must be sent as text.')
  }
  await fileService.save(project, path, req.body)
  res.status(204).end()
}

// After the text parser of PUT .../files/content: a body over the limit gets
// the same 413 FILE_TOO_LARGE as opening a file that is too big.
export const fileTooLarge: ErrorRequestHandler = (err, _req, _res, next) => {
  if (err?.type === 'entity.too.large') {
    next(new HttpError(413, 'FILE_TOO_LARGE', 'The file is too large for the editor.'))
    return
  }
  next(err)
}