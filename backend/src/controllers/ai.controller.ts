import type { Request, Response } from 'express'
import { HttpError } from '../errors/http-error.js'
import { projectService } from '../services/project.service.js'
import { codeCompletionService } from '../services/code-completion.service.js'
import { codeCompletionSchema } from '../validators/ai.validator.js'
import { validate } from '../validators/validate.js'

// Receives only the current editor's bounded context; it never reads the workspace.
export async function completeCode(req: Request, res: Response): Promise<void> {
  await projectService.getOwned(req.user!.id, String(req.params.projectId))
  const input = validate(codeCompletionSchema, req.body)
  const completion = await codeCompletionService.complete(input)
  res.json({ completion })
}
