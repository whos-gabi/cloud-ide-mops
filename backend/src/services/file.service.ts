import { WorkspaceManagerError, workspaceManager } from '../clients/workspace-manager.client.js'
import { HttpError } from '../errors/http-error.js'
import type { Project } from '../models/project.model.js'
import { projectRepository } from '../repositories/project.repository.js'
import { isValidPath, type CreateEntryInput, type DeleteEntryInput } from '../validators/file.validator.js'
import type { FileEntryView } from '../views/file.view.js'

const NAME_TAKEN = 'Există deja un element cu acest nume.'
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
      return new HttpError(400, 'INVALID_PATH', 'Calea nu este validă.')
    case 413:
      return new HttpError(413, 'FILE_TOO_LARGE', 'Fișierul este prea mare pentru editor.')
    case 503:
      return new HttpError(
        503,
        'WORKSPACE_UNAVAILABLE',
        'Mediul de lucru al proiectului nu răspunde acum. Încearcă din nou peste câteva secunde.',
      )
    default:
      console.error('workspace-manager error:', err)
      return new HttpError(502, 'WORKSPACE_ERROR', 'Mediul de lucru al proiectului a răspuns cu o eroare. Încearcă din nou.')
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
      throw toHttpError(err, 'Directorul nu există.')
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
      throw new HttpError(400, 'VALIDATION_ERROR', 'Datele trimise nu sunt valide.', { name: 'Calea este prea lungă.' })
    }
    try {
      if (type === 'file') {
        await workspaceManager.createFile(project.workspaceId, path, '')
      } else {
        await workspaceManager.createDirectory(project.workspaceId, path)
      }
    } catch (err) {
      throw toHttpError(err, 'Directorul în care creezi nu mai există.')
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
      throw toHttpError(err, 'Fișierul nu mai există.')
    }
    if (bytes.length > MAX_EDITOR_FILE_BYTES) {
      throw new HttpError(413, 'FILE_TOO_LARGE', 'Fișierul este prea mare pentru editor.')
    }
    try {
      if (bytes.includes(0)) throw new Error('NUL byte')
      return utf8.decode(bytes)
    } catch {
      throw new HttpError(415, 'NOT_A_TEXT_FILE', 'Fișierul nu este text și nu poate fi deschis în editor.')
    }
  }

  // Replaces the whole file. Saving a file that was deleted meanwhile creates
  // it again, as long as its directory still exists.
  async save(project: Project, path: string, content: string): Promise<void> {
    try {
      await workspaceManager.updateFile(project.workspaceId, path, content)
    } catch (err) {
      throw toHttpError(err, 'Directorul fișierului nu mai există.')
    }
    await projectRepository.touch(project.id)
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
      throw toHttpError(err, 'Elementul nu mai există.')
    }
    await projectRepository.touch(project.id)
  }
}

export const fileService = new FileService()
