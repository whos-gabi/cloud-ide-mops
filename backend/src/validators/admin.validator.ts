import { z } from 'zod'

const INVALID_PAGE = 'The page must be a whole number, 1 or more.'

const search = (max: number) =>
  z
    .string({ error: 'Invalid search.' })
    .trim()
    .max(max, { error: `The search can be at most ${max} characters.` })
    .default('')

// GET /api/admin/users?search=&page=
export const listUsersQuerySchema = z.object({
  search: search(254),
  page: z.coerce
    .number({ error: INVALID_PAGE })
    .int({ error: INVALID_PAGE })
    .min(1, { error: INVALID_PAGE })
    .max(1_000_000, { error: INVALID_PAGE })
    .default(1),
})

// GET /api/admin/users/:userId/workspaces?search=. Project names are stored NFC.
export const searchWorkspacesQuerySchema = z.object({
  search: search(100).transform((value) => value.normalize('NFC')),
})

export type ListUsersQuery = z.output<typeof listUsersQuerySchema>
export type SearchWorkspacesQuery = z.output<typeof searchWorkspacesQuerySchema>
