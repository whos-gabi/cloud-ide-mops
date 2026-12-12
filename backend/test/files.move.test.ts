// US09 · Redenumire și mutare fișiere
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
  const { user } = await res.json()
  return { id: user.id, cookie: `sid=${getSetCookie(res, 'sid')!.value}` }
}

// A python project with main.py, src/ (with util.py) and docs/.
async function newProject(): Promise<TestProject> {
  const owner = await loggedIn()
  const res = await fetch(`${server.url}/api/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: owner.cookie },
    body: JSON.stringify({ name: `Proiect ${Math.random()}`, language: 'python' }),
  })
  assert.equal(res.status, 201)
  const { project } = await res.json()
  const row = await dataSource.getRepository(Project).findOneByOrFail({ id: project.id })
  const workspace = workspaces.workspaces.get(row.workspaceId)!
  workspace.files.set('src', { type: 'directory' })
  workspace.files.set('src/util.py', { type: 'file', content: 'x = 1' })
  workspace.files.set('docs', { type: 'directory' })
  return { id: project.id, owner, workspace }
}

const move = (project: TestProject, body: unknown, as: TestUser | null = project.owner) =>
  fetch(`${server.url}/api/projects/${project.id}/files/move`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(as && { Cookie: as.cookie }) },
    body: JSON.stringify(body),
  })

const paths = (project: TestProject) => [...project.workspace.files.keys()].sort()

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

describe('POST /api/projects/:projectId/files/move', () => {
  it('renames a file in its directory and returns the new entry', async () => {
    const project = await newProject()
    const res = await move(project, { path: 'main.py', parent: '', name: 'app.py' })
    assert.equal(res.status, 200)
    assert.deepEqual(await res.json(), { entry: { name: 'app.py', path: 'app.py' } })
    assert.deepEqual(paths(project), ['app.py', 'docs', 'src', 'src/util.py'])
  })

  it('moves a file to another directory, keeping its content', async () => {
    const project = await newProject()
    const res = await move(project, { path: 'src/util.py', parent: 'docs', name: 'util.py' })
    assert.equal(res.status, 200)
    assert.deepEqual((await res.json()).entry, { name: 'util.py', path: 'docs/util.py' })
    assert.deepEqual(project.workspace.files.get('docs/util.py'), { type: 'file', content: 'x = 1' })
  })

  it('moves a directory with everything in it, also to the root', async () => {
    const project = await newProject()
    assert.equal((await move(project, { path: 'src', parent: 'docs', name: 'src' })).status, 200)
    assert.deepEqual(paths(project), ['docs', 'docs/src', 'docs/src/util.py', 'main.py'])
    assert.equal((await move(project, { path: 'docs/src', parent: '', name: 'lib' })).status, 200)
    assert.deepEqual(paths(project), ['docs', 'lib', 'lib/util.py', 'main.py'])
  })

  it('refuses a name that is already used in the target directory', async () => {
    const project = await newProject()
    project.workspace.files.set('docs/main.py', { type: 'file', content: '' })
    const res = await move(project, { path: 'main.py', parent: 'docs', name: 'main.py' })
    assert.equal(res.status, 409)
    assert.deepEqual(await res.json(), {
      error: 'An item with this name already exists.',
      code: 'NAME_TAKEN',
      fields: { name: 'An item with this name already exists.' },
    })
    assert.ok(project.workspace.files.has('main.py'))
  })

  it('refuses to move a directory into itself', async () => {
    const project = await newProject()
    const res = await move(project, { path: 'src', parent: 'src', name: 'src' })
    assert.equal(res.status, 400)
    assert.equal((await res.json()).code, 'INVALID_MOVE')
  })

  it('answers 404 when the item or the target directory is gone', async () => {
    const project = await newProject()
    assert.equal((await move(project, { path: 'nope.py', parent: '', name: 'x.py' })).status, 404)
    assert.equal((await move(project, { path: 'main.py', parent: 'gone', name: 'main.py' })).status, 404)
  })

  it('validates the new name like creating one', async () => {
    const project = await newProject()
    for (const name of ['', 'a/b', '..']) {
      const res = await move(project, { path: 'main.py', parent: '', name })
      assert.equal(res.status, 400, name)
      assert.ok((await res.json()).fields.name, name)
    }
    const res = await move(project, { path: '', parent: 'docs', name: 'x' })
    assert.equal(res.status, 400)
  })

  it('works only for the owner and a logged-in user', async () => {
    const project = await newProject()
    const stranger = await loggedIn()
    assert.equal((await move(project, { path: 'main.py', parent: '', name: 'a.py' }, stranger)).status, 404)
    assert.equal((await move(project, { path: 'main.py', parent: '', name: 'a.py' }, null)).status, 401)
    assert.ok(project.workspace.files.has('main.py'))
  })
})
