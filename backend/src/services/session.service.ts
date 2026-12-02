import { config } from '../config/config.js'
import type { Session } from '../models/session.model.js'
import { sessionRepository } from '../repositories/session.repository.js'
import { generateSessionToken, hashSessionToken } from '../utils/session-token.js'

// The column's length; a longer User-Agent is cut.
const USER_AGENT_MAX_LENGTH = 512

export interface StartedSession {
  token: string
  expiresAt: Date
}

export class SessionService {
  // `userAgent` is saved as is; the admin panel shows it as "Chrome on macOS".
  async start(userId: string, userAgent?: string): Promise<StartedSession> {
    const token = generateSessionToken()
    const expiresAt = new Date(Date.now() + config.session.ttlMs)
    await sessionRepository.create({
      tokenHash: hashSessionToken(token),
      userId,
      expiresAt,
      userAgent: userAgent?.slice(0, USER_AGENT_MAX_LENGTH) || null,
    })
    return { token, expiresAt }
  }

  // US03. Only this session; the user stays logged in on other devices.
  async end(token: string): Promise<void> {
    await sessionRepository.deleteByTokenHash(hashSessionToken(token))
  }

  // The unexpired session for this token, with its user. Also records that it
  // was used, at most every few minutes so not every request writes.
  async authenticate(token: string): Promise<Session | null> {
    const session = await sessionRepository.findActive(hashSessionToken(token))
    if (session && Date.now() - session.lastSeenAt.getTime() >= config.session.lastSeenUpdateMs) {
      await sessionRepository.touch(session.id)
    }
    return session
  }
}

export const sessionService = new SessionService()
