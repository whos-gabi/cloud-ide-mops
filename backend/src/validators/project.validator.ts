import { z } from 'zod'
import { LANGUAGES } from '../models/project.model.js'

const NAME_REQUIRED = 'Enter a project name.'

export const createProjectSchema = z.object({
  name: z
    .string({ error: NAME_REQUIRED })
    .trim()
    // "ă" typed as one character or as "a" + accent is the same name.
    .normalize('NFC')
    .min(1, { error: NAME_REQUIRED })
    .max(100, { error: 'The name can be at most 100 characters.' })
    // Control and invisible characters (zero-width space, right-to-left
    // override, line separators) would let two names look the same. The
    // zero-width joiner stays allowed: emoji like 👩‍💻 need it.
    .regex(/^(?:[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]|\u200D)*$/u, {
      error: 'The name cannot contain control or invisible characters.',
    }),
  language: z.enum(LANGUAGES, { error: 'Choose a language: Python, JavaScript, Java or C++.' }),
})

// US06: a new name follows the same rules as at creation.
export const renameProjectSchema = createProjectSchema.pick({ name: true })

export type CreateProjectInput = z.output<typeof createProjectSchema>
export type RenameProjectInput = z.output<typeof renameProjectSchema>
