import type { Request, Response } from 'express'
import { environmentService } from '../services/environment.service.js'
import { projectService } from '../services/project.service.js'
import { createProjectSchema, renameProjectSchema } from '../validators/project.validator.js'
import { validate } from '../validators/validate.js'
import { toProjectListItemView, toProjectView } from '../views/project.view.js'

// GET /api/projects. Each project with its environment's status.
export async function listProjects(req: Request, res: Response): Promise<void> {
  const projects = await projectService.list(req.user!.id)
  res.json({ projects: projects.map(({ project, status }) => toProjectListItemView(project, status)) })
}

// POST /api/projects. Answers once the workspace is up and has the starter file.
export async function createProject(req: Request, res: Response): Promise<void> {
  const input = validate(createProjectSchema, req.body)
  const project = await projectService.create(req.user!.id, input)
  res.status(201).json({ project: toProjectView(project) })
}

// GET /api/projects/:projectId
export async function getProject(req: Request, res: Response): Promise<void> {
  const project = await projectService.getOwned(req.user!.id, String(req.params.projectId))
  res.json({ project: toProjectView(project) })
}

// PATCH /api/projects/:projectId
export async function renameProject(req: Request, res: Response): Promise<void> {
  const input = validate(renameProjectSchema, req.body)
  const project = await projectService.rename(req.user!.id, String(req.params.projectId), input)
  res.json({ project: toProjectView(project) })
}

// DELETE /api/projects/:projectId. The project, its files and its environment.
export async function deleteProject(req: Request, res: Response): Promise<void> {
  await projectService.delete(req.user!.id, String(req.params.projectId))
  res.status(204).end()
}

// POST /api/projects/:projectId/share
export async function shareProject(req: Request, res: Response): Promise<void> {
  const project = await projectService.generateShareLink(req.user!.id, String(req.params.projectId))
  res.json({ project: toProjectView(project) })
}

// DELETE /api/projects/:projectId/share
export async function revokeShareProject(req: Request, res: Response): Promise<void> {
  const project = await projectService.revokeShareLink(req.user!.id, String(req.params.projectId))
  res.json({ project: toProjectView(project) })
}

// GET /api/shared/:token
export async function getSharedProject(req: Request, res: Response): Promise<void> {
  const project = await projectService.getByShareToken(String(req.params.token))
  await environmentService.ensureRunning(project)
  res.json({
    project: {
      id: project.id,
      name: project.name,
      language: project.language,
      createdAt: project.createdAt.toISOString(),
      updatedAt: project.updatedAt.toISOString(),
    },
  })
}


// POST /api/shared/:token/copy (requires authentication)
export async function copySharedProject(req: Request, res: Response): Promise<void> {
  const project = await projectService.copySharedProject(req.user!.id, String(req.params.token))
  res.status(201).json({ project: toProjectView(project) })
}