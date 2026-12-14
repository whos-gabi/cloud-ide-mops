import { streamCodeCompletion, type GroqCompletionRequest } from '../clients/groq.client.js'
import { config } from '../config/config.js'
import { HttpError } from '../errors/http-error.js'
import type { CodeCompletionInput } from '../validators/ai.validator.js'

type CompletionStreamer = (request: GroqCompletionRequest) => AsyncIterable<string>

function nestedProviderMessage(message: string): string {
  let current = message
  for (let depth = 0; depth < 2; depth++) {
    let parsed: unknown
    try {
      parsed = JSON.parse(current)
    } catch {
      break
    }
    if (typeof parsed !== 'object' || parsed === null || !('error' in parsed)) break
    const providerError = parsed.error
    if (
      typeof providerError !== 'object' ||
      providerError === null ||
      !('message' in providerError) ||
      typeof providerError.message !== 'string'
    ) {
      break
    }
    current = providerError.message
  }
  return current
}

export class CodeCompletionService {
  constructor(private readonly stream: CompletionStreamer = streamCodeCompletion) {}

  async complete(input: CodeCompletionInput): Promise<string> {
    if (!config.groq.apiKey) {
      throw new HttpError(503, 'AI_NOT_CONFIGURED', 'Groq is not configured.')
    }

    // Provider failures use 503, never 502/504: Cloudflare swaps an origin 502/504
    // for its own HTML page, and the editor then only shows "Something went wrong.".
    let completion = ''
    try {
      for await (const text of this.stream({
        apiKey: config.groq.apiKey,
        model: config.groq.model,
        ...input,
      })) {
        completion += text
      }
    } catch (error) {
      const statusCode =
        error instanceof Error && 'status' in error && typeof error.status === 'number'
          ? error.status
          : undefined
      const details = nestedProviderMessage(error instanceof Error ? error.message : 'Unknown provider error')
        .replaceAll(config.groq.apiKey, '[redacted]')
        .replace(/[\r\n\t]+/g, ' ')
        .slice(0, 300)
      console.error(`Groq completion request failed (${statusCode ?? 'unknown'}): ${details}`)

      if (
        error instanceof Error &&
        (error.name === 'AbortError' || error.message === 'This operation was aborted')
      ) {
        throw new HttpError(503, 'AI_PROVIDER_TIMEOUT', 'Groq timed out. Please try again.')
      }

      if (statusCode === 429) {
        throw new HttpError(429, 'AI_PROVIDER_RATE_LIMITED', `Groq rate/quota limit: ${details}`)
      }

      if (statusCode === 503) {
        throw new HttpError(503, 'AI_PROVIDER_UNAVAILABLE', `Groq is temporarily unavailable: ${details}`)
      }

      throw new HttpError(503, 'AI_PROVIDER_ERROR', `Groq request failed: ${details}`)
    }

    if (!completion.trim()) {
      throw new HttpError(503, 'AI_EMPTY_COMPLETION', 'The AI provider returned an empty completion.')
    }

    return completion
  }
}

export const codeCompletionService = new CodeCompletionService()
