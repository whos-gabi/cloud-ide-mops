import type { EntityManager } from 'typeorm'
import { dataSource } from '../database/data-source.js'
import { containing } from '../database/like.js'
import { Project } from '../models/project.model.js'

export type NewProject = Pick<Project, 'userId' | 'name' | 'language' | 'workspaceId'>

export class ProjectRepository {
  async create(data: NewProject, manager: EntityManager = dataSource.manager): Promise<Project> {
    const projects = manager.getRepository(Project)
    return projects.save(projects.create(data))
  }

  async countByUser(userId: string, manager: EntityManager = dataSource.manager): Promise<number> {
    return manager.getRepository(Project).countBy({ userId })
  }

  async delete(id: string): Promise<void> {
    await dataSource.getRepository(Project).delete({ id })
  }

  // Only if it belongs to the user.
  async findOwned(id: string, userId: string): Promise<Project | null> {
    return dataSource.getRepository(Project).findOneBy({ id, userId })
  }

  // Throws the unique violation if the user has another project with this name.
  async rename(id: string, name: string): Promise<void> {
    await dataSource
      .createQueryBuilder()
      .update(Project)
      .set({ name, updatedAt: () => 'now()' })
      .where('id = :id', { id })
      .execute()
  }

  // Marks the project as changed now (e.g. a file was added).
  async touch(id: string): Promise<void> {
    await dataSource
      .createQueryBuilder()
      .update(Project)
      .set({ updatedAt: () => 'now()' })
      .where('id = :id', { id })
      .execute()
  }

  // The user's projects, most recently changed first.
  async findByUser(userId: string): Promise<Project[]> {
    return dataSource.getRepository(Project).find({
      where: { userId },
      order: { updatedAt: 'DESC', createdAt: 'DESC' },
    })
  }

  // Like findByUser, only the projects whose name contains `search` (any letter case).
  async searchByUser(userId: string, search: string): Promise<Project[]> {
    return dataSource.getRepository(Project).find({
      where: search ? { userId, name: containing(search) } : { userId },
      order: { updatedAt: 'DESC', createdAt: 'DESC' },
    })
  }

  // Projects per user, for the given users; users without any are left out.
  async countByUsers(userIds: string[]): Promise<Map<string, number>> {
    if (userIds.length === 0) return new Map()
    const rows: { userId: string; count: string }[] = await dataSource
      .getRepository(Project)
      .createQueryBuilder('project')
      .select('project.userId', 'userId')
      .addSelect('COUNT(*)', 'count')
      .where('project.userId IN (:...userIds)', { userIds })
      .groupBy('project.userId')
      .getRawMany()
    return new Map(rows.map((row) => [row.userId, Number(row.count)]))
  }

  async setShareToken(
    id: string,
    shareToken: string | null,
    manager: EntityManager = dataSource.manager,
  ): Promise<void> {
    await manager
      .createQueryBuilder()
      .update(Project)
      // Keeps "updatedAt": sharing doesn't change the project, so it stays in place in the list.
      .set({ shareToken, updatedAt: () => '"updatedAt"' })
      .where('id = :id', { id })
      .execute()
  }

  async findByShareToken(shareToken: string): Promise<Project | null> {
    return dataSource.getRepository(Project).findOneBy({ shareToken })
  }
}

export const projectRepository = new ProjectRepository()
