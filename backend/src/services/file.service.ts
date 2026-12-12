import { WorkspaceManagerError, workspaceManager } from '../clients/workspace-manager.client.js'
import { HttpError } from '../errors/http-error.js'
import type { Project } from '../models/project.model.js'
import { projectRepository } from '../repositories/project.repository.js'
import {
  isValidPath,
  type CreateEntryInput,
  type DeleteEntryInput,
  type MoveEntryInput,
} from '../validators/file.validator.js'
import type { FileEntryView, MovedEntryView } from '../views/file.view.js'

const NAME_TAKEN = 'An item with this name already exists.'
// US07: the editor opens and saves files up to this size (the body limit of
// PUT .../files/content uses the same value).
export const MAX_EDITOR_FILE_BYTES = 2 * 1024 * 1024
const utf8 = new TextDecoder('utf-8', { fatal: true })
// One collator for every comparison: creating one per call is slow on big directories.
const byName = new Intl.Collator('ro', { sensitivity: 'base', numeric: true })

const joinPath = (parent: string, name: string) => (parent ? `${parent}/${name}` : name)

// Turns workspace-manager's answer into one for the user. `notFound` says
// what was missing in this operation. Its status never reaches the browser
// as is: e.g. its 401 (token out of sync) would look like a lost session.
function toHttpError(err: unknown, notFound: string): unknown {
  if (!(err instanceof WorkspaceManagerError)) return err
  switch (err.status) {
    case 409:
      return new HttpError(409, 'NAME_TAKEN', NAME_TAKEN, { name: NAME_TAKEN })
    case 404:
      return new HttpError(404, 'PATH_NOT_FOUND', notFound)
    // E.g. the parent is a file, or a directory was deleted as a file.
    case 400:
      return new HttpError(400, 'INVALID_PATH', 'Invalid path.')
    case 413:
      return new HttpError(413, 'FILE_TOO_LARGE', 'The file is too large for the editor.')
    case 503:
      return new HttpError(
        503,
        'WORKSPACE_UNAVAILABLE',
        'The project’s environment is not responding right now. Try again in a few seconds.',
      )
    default:
      console.error('workspace-manager error:', err)
      return new HttpError(502, 'WORKSPACE_ERROR', 'The project’s environment returned an error. Try again.')
  }
}

// US08. Files live in the project's workspace; workspace-manager enforces the
// rules (unique names, existing parent), this only translates.
export class FileService {
  // One directory level: directories first, then files, each by name.
  async list(project: Project, path: string): Promise<FileEntryView[]> {
    let directory
    try {
      directory = await workspaceManager.listDirectory(project.workspaceId, path)
    } catch (err) {
      throw toHttpError(err, 'Folder not found.')
    }
    return (directory.children ?? [])
      .filter((child) => child.type === 'file' || child.type === 'directory')
      .map((child) => ({
        name: child.name,
        path: joinPath(path, child.name),
        type: child.type as FileEntryView['type'],
        ...(child.type === 'file' && { size: child.size ?? 0 }),
      }))
      .sort(
        (a, b) =>
          Number(b.type === 'directory') - Number(a.type === 'directory') ||
          byName.compare(a.name, b.name) ||
          a.name.localeCompare(b.name),
      )
  }

  async create(project: Project, { parent, name, type }: CreateEntryInput): Promise<FileEntryView> {
    const path = joinPath(parent, name)
    if (!isValidPath(path)) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'Invalid data.', { name: 'The path is too long.' })
    }
    try {
      if (type === 'file') {
        await workspaceManager.createFile(project.workspaceId, path, '')
      } else {
        await workspaceManager.createDirectory(project.workspaceId, path)
      }
    } catch (err) {
      throw toHttpError(err, 'The folder you are creating in no longer exists.')
    }
    await projectRepository.touch(project.id)
    return { name, path, type, ...(type === 'file' && { size: 0 }) }
  }

  // US07. Only text: a file with a NUL byte or that isn't valid UTF-8 (an
  // image, a compiled program) can't be edited as text.
  async read(project: Project, path: string): Promise<string> {
    let bytes: Buffer
    try {
      bytes = await workspaceManager.readFile(project.workspaceId, path)
    } catch (err) {
      throw toHttpError(err, 'The file no longer exists.')
    }
    if (bytes.length > MAX_EDITOR_FILE_BYTES) {
      throw new HttpError(413, 'FILE_TOO_LARGE', 'The file is too large for the editor.')
    }
    try {
      if (bytes.includes(0)) throw new Error('NUL byte')
      return utf8.decode(bytes)
    } catch {
      throw new HttpError(415, 'NOT_A_TEXT_FILE', 'This is not a text file and cannot be opened in the editor.')
    }
  }

  // Replaces the whole file. Saving a file that was deleted meanwhile creates
  // it again, as long as its directory still exists.
  async save(project: Project, path: string, content: string): Promise<void> {
    try {
      await workspaceManager.updateFile(project.workspaceId, path, content)
    } catch (err) {
      throw toHttpError(err, 'The file’s folder no longer exists.')
    }
    await projectRepository.touch(project.id)
  }

  // US09. Rename and move: a directory goes with everything in it. Moving
  // onto itself changes nothing and succeeds.
  async move(project: Project, { path, parent, name }: MoveEntryInput): Promise<MovedEntryView> {
    const destination = joinPath(parent, name)
    if (!isValidPath(destination)) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'Invalid data.', { name: 'The path is too long.' })
    }
    if (destination === path) return { name, path }
    if (destination.startsWith(`${path}/`)) {
      throw new HttpError(400, 'INVALID_MOVE', 'A folder cannot be moved into itself.')
    }
    try {
      await workspaceManager.moveEntry(project.workspaceId, path, destination)
    } catch (err) {
      if (err instanceof WorkspaceManagerError && err.status === 400) {
        throw new HttpError(400, 'INVALID_MOVE', 'This item cannot be moved there.')
      }
      throw toHttpError(err, 'The item or the target folder no longer exists.')
    }
    await projectRepository.touch(project.id)
    return { name, path: destination }
  }

  // A directory goes with everything in it.
  async delete(project: Project, { path, type }: DeleteEntryInput): Promise<void> {
    try {
      if (type === 'file') {
        await workspaceManager.deleteFile(project.workspaceId, path)
      } else {
        await workspaceManager.deleteDirectory(project.workspaceId, path)
      }
    } catch (err) {
      throw toHttpError(err, 'The item no longer exists.')
    }
    await projectRepository.touch(project.id)
  }
}

export const fileService = new FileService()
