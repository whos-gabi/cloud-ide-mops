import type { EntityManager } from 'typeorm'
import { dataSource } from '../database/data-source.js'
import { containing } from '../database/like.js'
import { User, type Role } from '../models/user.model.js'

export type NewUser = Pick<User, 'email' | 'passwordHash'>

export class UserRepository {
  async create(data: NewUser, manager: EntityManager = dataSource.manager): Promise<User> {
    const users = manager.getRepository(User)
    return users.save(users.create(data))
  }

  // The only query that loads passwordHash; use it just to check a password.
  async findByEmailWithPassword(email: string): Promise<User | null> {
    return dataSource.getRepository(User).findOne({
      where: { email },
      select: { id: true, email: true, passwordHash: true, role: true, createdAt: true, updatedAt: true },
    })
  }

  async findById(id: string): Promise<User | null> {
    return dataSource.getRepository(User).findOneBy({ id })
  }

  // One page of users, newest first, and how many match in total. An empty
  // `search` matches everyone.
  async search(search: string, offset: number, limit: number): Promise<[User[], number]> {
    return dataSource.getRepository(User).findAndCount({
      where: search ? { email: containing(search) } : {},
      order: { createdAt: 'DESC', id: 'ASC' },
      skip: offset,
      take: limit,
    })
  }

  // False if there's no user with this email.
  async setRoleByEmail(email: string, role: Role): Promise<boolean> {
    const result = await dataSource.getRepository(User).update({ email }, { role })
    return (result.affected ?? 0) > 0
  }
}

export const userRepository = new UserRepository()
