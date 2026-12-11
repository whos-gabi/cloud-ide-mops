import { apiRequest } from './client'

interface CodeCompletionInput {
  language: string
  prefix: string
  suffix: string
}

export const aiApi = {
  complete: (projectId: string, input: CodeCompletionInput) =>
    apiRequest<{ completion: string }>(`/projects/${encodeURIComponent(projectId)}/ai/completion`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
}
