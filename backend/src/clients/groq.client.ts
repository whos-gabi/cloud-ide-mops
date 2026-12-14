import OpenAI from 'openai'

export interface GroqCompletionRequest {
  apiKey: string
  model: string
  language: string
  prefix: string
  suffix: string
}

export async function* streamCodeCompletion({
  apiKey,
  model,
  language,
  prefix,
  suffix,
}: GroqCompletionRequest): AsyncGenerator<string> {
  const client = new OpenAI({
    apiKey,
    baseURL: 'https://api.groq.com/openai/v1',
    timeout: 45_000,
  })
  const stream = await client.chat.completions.create({
    model,
    messages: [
      {
        role: 'user',
        content: `Complete the code at the cursor with the shortest useful insertion. Return only code, with no explanation or markdown fences. Do not repeat the prefix or output the suffix.\n\nLanguage: ${language}\n\nCode before cursor:\n${prefix}\n\nCode after cursor (context only):\n${suffix}`,
      },
    ],
    temperature: 0.2,
    max_completion_tokens: 512,
    // gpt-oss models reason before answering; keep that short so the 512 tokens
    // are left for the code itself.
    ...(model.startsWith('openai/gpt-oss') && { reasoning_effort: 'low' as const }),
    stream: true,
  })

  for await (const chunk of stream) {
    const text = chunk.choices[0]?.delta?.content
    if (text) yield text
  }
}
