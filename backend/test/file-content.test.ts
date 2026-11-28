// US07 · Editor de cod: deschiderea și salvarea fișierelor
import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { config } from '../src/config/config.js'
import { dataSource } from '../src/database/data-source.js'
import { Project } from '../src/models/project.model.js'
import { setupDatabase, teardownDatabase, testEmail } from './helpers/database.js'
import { startFakeWorkspaceManager, type FakeWorkspace, type FakeWorkspaceManager } from './helpers/fake-workspace-manager.js'
import { getSetCookie, startServer, type TestServer } from './helpers/server.js'

const PASSWORD = 'parola-buna'
const TOKEN = 'test-workspace-manager-token'

let server: TestServer
let workspaces: FakeWorkspaceManager
const savedConfig = { ...config.workspaceManager }

interface TestUser {
  id: string
  cookie: string
}

interface TestProject {
  id: string
  owner: TestUser
  workspace: FakeWorkspace
}

async function loggedIn(): Promise<TestUser> {
  const email = testEmail()
  assert.equal((await server.postJson('/api/auth/register', { email, password: PASSWORD })).status, 201)
  const res = await server.postJson('/api/auth/login', { email, password: PASSWORD })
  assert.equal(res.status, 200)
  const { user } = await res.json()
  return { id: user.id, cookie: `sid=${getSetCookie(res, 'sid')!.value}` }
}

// A python project: its workspace starts with main.py.
async function newProject(owner?: TestUser): Promise<TestProject> {
  owner ??= await loggedIn()
  const res = await fetch(`${server.url}/api/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: owner.cookie },
    body: JSON.stringify({ name: `Proiect ${Math.random()}`, language: 'python' }),
  })
  assert.equal(res.status, 201)
  const { project } = await res.json()
  const row = await dataSource.getRepository(Project).findOneByOrFail({ id: project.id })
  return { id: project.id, owner, workspace: workspaces.workspaces.get(row.workspaceId)! }
}

const call = (user: TestUser | null, method: string, path: string, body?: unknown) =>
  fetch(`${server.url}${path}`, {
    method,
    headers: {
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(user && { Cookie: user.cookie }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

const filesUrl = (project: TestProject, query: Record<string, string> = {}) => {
  const params = new URLSearchParams(query).toString()
  return `/api/projects/${project.id}/files${params ? `?${params}` : ''}`
}
const create = (project: TestProject, body: unknown, as: TestUser = project.owner) =>
  call(as, 'POST', filesUrl(project), body)
const contentUrl = (project: TestProject, path?: string) =>
  `/api/projects/${project.id}/files/content${path === undefined ? '' : `?${new URLSearchParams({ path })}`}`
const read = (project: TestProject, path?: string, as: TestUser | null = project.owner) =>
  call(as, 'GET', contentUrl(project, path))
const save = (
  project: TestProject,
  path: string | undefined,
  content: string,
  { as = project.owner, type = 'text/plain; charset=utf-8' }: { as?: TestUser | null; type?: string } = {},
) =>
  fetch(`${server.url}${contentUrl(project, path)}`, {
    method: 'PUT',
    headers: { 'Content-Type': type, ...(as && { Cookie: as.cookie }) },
    body: content,
  })
const stored = (project: TestProject, path: string) => {
  const entry = project.workspace.files.get(path)
  return entry?.type === 'file' ? String(entry.content) : undefined
}

before(async () => {
  await setupDatabase()
  server = await startServer()
})

after(async () => {
  Object.assign(config.workspaceManager, savedConfig)
  await server.close()
  await teardownDatabase()
})

beforeEach(async () => {
  workspaces = await startFakeWorkspaceManager({ token: TOKEN })
  Object.assign(config.workspaceManager, { url: workspaces.url, token: TOKEN, readyTimeoutMs: 1_000, retryIntervalMs: 10 })
})

afterEach(() => workspaces.close())

describe('GET /api/projects/:projectId/files/content', () => {
  it('returns the content of the starter file', async () => {
    const project = await newProject()
    const res = await read(project, 'main.py')
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { path: 'main.py', content: 'print("Hello, world!")\n' })
  })

  it('returns a file inside a directory, with diacritics and emoji intact', async () => {
    const project = await newProject()
    project.workspace.files.set('src', { type: 'directory' })
    project.workspace.files.set('src/țară.py', { type: 'file', content: '# Șir cu ă, î, ș 👩‍💻\n' })
    const res = await read(project, 'src/țară.py')
    assert.equal(res.status, 200)
    assert.equal((await res.json()).content, '# Șir cu ă, î, ș 👩‍💻\n')
  })

  it('opens an empty file', async () => {
    const project = await newProject()
    assert.equal((await create(project, { name: 'gol.py', type: 'file' })).status, 201)
    assert.deepEqual(await (await read(project, 'gol.py')).json(), { path: 'gol.py', content: '' })
  })

  it('refuses a file that is not text', async () => {
    const project = await newProject()
    project.workspace.files.set('logo.png', { type: 'file', content: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2]) })
    project.workspace.files.set('latin1.txt', { type: 'file', content: Buffer.from([0x63, 0x61, 0x66, 0xe9]) })
    for (const path of ['logo.png', 'latin1.txt']) {
      const res = await read(project, path)
      assert.equal(res.status, 415)
      assert.equal((await res.json()).code, 'NOT_A_TEXT_FILE')
    }
  })

  it('refuses a file over 2 MB', async () => {
    const project = await newProject()
    project.workspace.files.set('mare.txt', { type: 'file', content: 'a'.repeat(2 * 1024 * 1024 + 1) })
    const res = await read(project, 'mare.txt')
    assert.equal(res.status, 413)
    assert.equal((await res.json()).code, 'FILE_TOO_LARGE')
  })

  it('answers 404 for a missing file and 400 for a directory', async () => {
    const project = await newProject()
    project.workspace.files.set('src', { type: 'directory' })
    const missing = await read(project, 'lipsa.py')
    assert.equal(missing.status, 404)
    assert.equal((await missing.json()).code, 'PATH_NOT_FOUND')
    const directory = await read(project, 'src')
    assert.equal(directory.status, 400)
    assert.equal((await directory.json()).code, 'INVALID_PATH')
  })

  it('needs a path that is not the root and stays inside the project', async () => {
    const project = await newProject()
    for (const path of [undefined, '', '../secret', 'a/../../b']) {
      const res = await read(project, path)
      assert.equal(res.status, 400, `path ${path}`)
      assert.equal((await res.json()).code, 'VALIDATION_ERROR')
    }
  })
})

describe('PUT /api/projects/:projectId/files/content', () => {
  it('saves the new content and marks the project as changed', async () => {
    const owner = await loggedIn()
    const project = await newProject(owner)
    const other = await newProject(owner)

    const res = await save(project, 'main.py', 'print("Altceva")\n# ă î ș ț\n')

    assert.equal(res.status, 204)
    assert.equal(stored(project, 'main.py'), 'print("Altceva")\n# ă î ș ț\n')
    assert.equal((await (await read(project, 'main.py')).json()).content, 'print("Altceva")\n# ă î ș ț\n')
    const { projects } = await (await call(owner, 'GET', '/api/projects')).json()
    assert.deepEqual(
      projects.map((p: { id: string }) => p.id),
      [project.id, other.id],
    )
  })

  it('saves an empty file', async () => {
    const project = await newProject()
    assert.equal((await save(project, 'main.py', '')).status, 204)
    assert.equal(stored(project, 'main.py'), '')
  })

  it('accepts a file of almost 2 MB and refuses a bigger one', async () => {
    const project = await newProject()
    assert.equal((await save(project, 'main.py', 'a'.repeat(2 * 1024 * 1024 - 10))).status, 204)
    const res = await save(project, 'main.py', 'a'.repeat(2 * 1024 * 1024 + 10))
    assert.equal(res.status, 413)
    assert.deepEqual(await res.json(), { error: 'The file is too large for the editor.', code: 'FILE_TOO_LARGE' })
    assert.equal(stored(project, 'main.py')?.length, 2 * 1024 * 1024 - 10)
  })

  it('needs the content as text/plain', async () => {
    const project = await newProject()
    const res = await save(project, 'main.py', JSON.stringify({ content: 'x' }), { type: 'application/json' })
    assert.equal(res.status, 415)
    assert.equal((await res.json()).code, 'TEXT_BODY_REQUIRED')
    assert.equal(stored(project, 'main.py'), 'print("Hello, world!")\n')
  })

  it('answers 404 when the file’s directory is gone and 400 for a directory', async () => {
    const project = await newProject()
    project.workspace.files.set('src', { type: 'directory' })
    const gone = await save(project, 'sters/a.py', 'x')
    assert.equal(gone.status, 404)
    assert.equal((await gone.json()).code, 'PATH_NOT_FOUND')
    assert.equal((await save(project, 'src', 'x')).status, 400)
  })

  it('needs a valid path', async () => {
    const project = await newProject()
    for (const path of [undefined, '', '../x.py']) {
      assert.equal((await save(project, path, 'x')).status, 400, `path ${path}`)
    }
  })
})

describe('file content: access and failures', () => {
  it('answers 404 for someone else’s project and touches nothing', async () => {
    const project = await newProject()
    const stranger = await loggedIn()
    assert.equal((await read(project, 'main.py', stranger)).status, 404)
    assert.equal((await save(project, 'main.py', 'furat', { as: stranger })).status, 404)
    assert.equal(stored(project, 'main.py'), 'print("Hello, world!")\n')
  })

  it('needs a logged-in user', async () => {
    const project = await newProject()
    assert.equal((await read(project, 'main.py', null)).status, 401)
    assert.equal((await save(project, 'main.py', 'x', { as: null })).status, 401)
  })

  it('answers 503 while the workspace does not respond', async () => {
    const project = await newProject()
    project.workspace.startingRequests = 2
    for (const res of [await read(project, 'main.py'), await save(project, 'main.py', 'x')]) {
      assert.equal(res.status, 503)
      assert.equal((await res.json()).code, 'WORKSPACE_UNAVAILABLE')
    }
  })
})
