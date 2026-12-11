import { z } from 'zod'

export const codeCompletionSchema = z.object({
  language: z
    .string({ error: 'Choose a language.' })
    .min(1, { error: 'Choose a language.' })
    .max(30, { error: 'The language name is too long.' })
    .regex(/^[A-Za-z0-9_+#.-]+$/, { error: 'Invalid language name.' }),
  prefix: z.string().max(12_000, { error: 'The code context is too long.' }),
  suffix: z.string().max(3_000, { error: 'The code context is too long.' }),
})

export type CodeCompletionInput = z.output<typeof codeCompletionSchema>
