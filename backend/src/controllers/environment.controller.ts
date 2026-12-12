import type { Request, Response } from 'express'
import { environmentService } from '../services/environment.service.js'
import { projectService } from '../services/project.service.js'

// Every route here is under /api/projects/:projectId, behind requireAuth.
const ownedProject = (req: Request) => projectService.getOwned(req.user!.id, String(req.params.projectId))

// GET /api/projects/:projectId/environment
export async function getEnvironment(req: Request, res: Response): Promise<void> {
  const project = await ownedProject(req)
  res.json({ status: await environmentService.status(project) })
}

// POST /api/projects/:projectId/environment/start. Answers right away; the
// environment may still be "starting".
export async function startEnvironment(req: Request, res: Response): Promise<void> {
  const project = await ownedProject(req)
  res.json({ status: await environmentService.start(project) })
}

// POST /api/projects/:projectId/environment/stop. US15: the files stay.
export async function stopEnvironment(req: Request, res: Response): Promise<void> {
  const project = await ownedProject(req)
  res.json({ status: await environmentService.stop(project) })
}

// DELETE /api/projects/:projectId/environment. US16: the files stay.
export async function deleteEnvironment(req: Request, res: Response): Promise<void> {
  const project = await ownedProject(req)
  await environmentService.delete(project)
  res.status(204).end()
}
