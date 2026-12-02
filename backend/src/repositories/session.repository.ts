import { MoreThan, type EntityManager } from 'typeorm'
import { dataSource } from '../database/data-source.js'
import { Session } from '../models/session.model.js'

export type NewSession = Pick<Session, 'tokenHash' | 'userId' | 'expiresAt' | 'userAgent'>

export class SessionRepository {
  async create(data: NewSession, manager: EntityManager = dataSource.manager): Promise<Session> {
    const sessions = manager.getRepository(Session)
    return sessions.save(sessions.create(data))
  }

  async deleteByTokenHash(tokenHash: string): Promise<void> {
    await dataSource.getRepository(Session).delete({ tokenHash })
  }

  // Only if the session is this user's. False if nothing was deleted.
  async deleteOwned(id: string, userId: string): Promise<boolean> {
    const result = await dataSource.getRepository(Session).delete({ id, userId })
    return (result.affected ?? 0) > 0
  }

  // Unexpired session for this token hash, with its user.
  async findActive(tokenHash: string): Promise<Session | null> {
    return dataSource.getRepository(Session).findOne({
      where: { tokenHash, expiresAt: MoreThan(new Date()) },
      relations: { user: true },
    })
  }

  // The user's unexpired sessions, most recently used first.
  async findActiveByUser(userId: string): Promise<Session[]> {
    return dataSource.getRepository(Session).find({
      where: { userId, expiresAt: MoreThan(new Date()) },
      order: { lastSeenAt: 'DESC', createdAt: 'DESC' },
    })
  }

  // Unexpired sessions per user, for the given users; users without any are left out.
  async countActiveByUsers(userIds: string[]): Promise<Map<string, number>> {
    if (userIds.length === 0) return new Map()
    const rows: { userId: string; count: string }[] = await dataSource
      .getRepository(Session)
      .createQueryBuilder('session')
      .select('session.userId', 'userId')
      .addSelect('COUNT(*)', 'count')
      .where('session.userId IN (:...userIds)', { userIds })
      .andWhere('session.expiresAt > :now', { now: new Date() })
      .groupBy('session.userId')
      .getRawMany()
    return new Map(rows.map((row) => [row.userId, Number(row.count)]))
  }

  // Marks the session as used now.
  async touch(id: string): Promise<void> {
    await dataSource
      .createQueryBuilder()
      .update(Session)
      .set({ lastSeenAt: () => 'now()' })
      .where('id = :id', { id })
      .execute()
  }
}

export const sessionRepository = new SessionRepository()
