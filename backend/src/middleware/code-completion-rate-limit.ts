import { rateLimit } from 'express-rate-limit'

export const codeCompletionRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 10,
  keyGenerator: (req) => req.user!.id,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({
      error: 'Too many completion requests. Please wait a minute and try again.',
      code: 'AI_RATE_LIMITED',
    })
  },
})
