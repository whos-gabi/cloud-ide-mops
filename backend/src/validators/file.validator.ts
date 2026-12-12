import { z } from 'zod'

const MAX_PATH = 1024
const MAX_NAME_BYTES = 255 // Linux limit for one file name
const CONTROL = /\p{Cc}/u
// New names also may not have invisible characters (zero-width space,
// right-to-left override, line separators): two names could look the same.
// The zero-width joiner stays allowed, emoji like 👩‍💻 need it. Paths only
// refuse control characters, so files made some other way can still be
// listed and deleted.
const CONTROL_OR_INVISIBLE = /(?!\u200D)[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u

function isValidName(name: string): boolean {
  return (
    name !== '' &&
    name !== '.' &&
    name !== '..' &&
    !name.includes('\\') &&
    !CONTROL.test(name) &&
    Buffer.byteLength(name) <= MAX_NAME_BYTES
  )
}

// A path relative to the project root, "a/b/c". "" is the root.
export function isValidPath(path: string): boolean {
  return path === '' || (path.length <= MAX_PATH && path.split('/').every(isValidName))
}

const INVALID_PATH = 'Invalid path.'
const path = z.string({ error: INVALID_PATH }).refine(isValidPath, { error: INVALID_PATH })
const NAME_REQUIRED = 'Enter a name.'

export const listFilesQuerySchema = z.object({
  path: path.default(''),
})

// A new file or directory name: one path segment.
const entryName = z
    .string({ error: NAME_REQUIRED })
    .trim()
    // "ă" typed as one character or as "a" + accent is the same name.
    .normalize('NFC')
    .min(1, { error: NAME_REQUIRED })
    .refine((name) => !name.includes('/') && !name.includes('\\'), { error: 'The name cannot contain "/" or "\\".' })
    .refine((name) => name !== '.' && name !== '..', { error: 'The name cannot be "." or "..".' })
    .refine((name) => !CONTROL_OR_INVISIBLE.test(name), {
      error: 'The name cannot contain control or invisible characters.',
    })
    .refine((name) => Buffer.byteLength(name) <= MAX_NAME_BYTES, { error: 'The name is too long.' })

export const createEntrySchema = z.object({
  // The directory to create in; "" is the project root.
  parent: path.default(''),
  name: entryName,
  type: z.enum(['file', 'directory'], { error: 'Choose file or folder.' }),
})

// US09. Rename (same parent, new name) and move (new parent) are one call.
export const moveEntrySchema = z.object({
  path: path.refine((value) => value !== '', { error: 'Choose what to move.' }),
  // The directory to move into; "" is the project root.
  parent: path.default(''),
  name: entryName,
})

export const deleteEntryQuerySchema = z.object({
  path: path.refine((value) => value !== '', { error: 'Choose what to delete.' }),
  type: z.enum(['file', 'directory'], { error: 'Choose file or folder.' }),
})

// US07: the file the editor opens or saves.
export const fileContentQuerySchema = z.object({
  path: path.refine((value) => value !== '', { error: 'Choose a file.' }),
})

export type CreateEntryInput = z.output<typeof createEntrySchema>
export type MoveEntryInput = z.output<typeof moveEntrySchema>
export type DeleteEntryInput = z.output<typeof deleteEntryQuerySchema>
export type FileContentQuery = z.output<typeof fileContentQuerySchema>
