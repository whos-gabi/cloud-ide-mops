import { z } from 'zod'

const email = z
  .string({ error: 'Enter your email.' })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'Invalid email address.' }).max(254, { error: 'The email address is too long.' }))

const password = z
  .string({ error: 'Enter your password.' })
  .min(8, { error: 'Password must be at least 8 characters.' })
  .max(128, { error: 'Password can be at most 128 characters.' })

export const registerSchema = z.object({ email, password })

export type RegisterInput = z.output<typeof registerSchema>

// Only checks presence: a malformed email is just wrong credentials (US02).
export const loginSchema = z.object({
  email: z.string({ error: 'Enter your email.' }).trim().toLowerCase().min(1, { error: 'Enter your email.' }),
  password: z.string({ error: 'Enter your password.' }).min(1, { error: 'Enter your password.' }),
})

export type LoginInput = z.output<typeof loginSchema>
