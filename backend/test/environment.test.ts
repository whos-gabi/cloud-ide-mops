// US16 · Ștergere mediu (și starea/pornirea mediului pe care se bazează)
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
const envUrl = (project: TestProject, suffix = '') => `/api/projects/${project.id}/environment${suffix}`
const status = async (project: TestProject) => {
  const res = await call(project.owner, 'GET', envUrl(project))
  assert.equal(res.status, 200)
  return (await res.json()).status
}
const deleteEnvironment = (project: TestProject, as: TestUser | null = project.owner) =>
  call(as, 'DELETE', envUrl(project))
const start = (project: TestProject, as: TestUser | null = project.owner) => call(as, 'POST', envUrl(project, '/start'))
const listRoot = (project: TestProject) => call(project.owner, 'GET', filesUrl(project))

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

describe('GET /api/projects/:projectId/environment', () => {
  it('says a new project’s environment is running', async () => {
    const project = await newProject()
    assert.equal(await status(project), 'running')
  })

  it('says starting while the pod is not up yet', async () => {
    const project = await newProject()
    project.workspace.startingRequests = 1
    assert.equal(await status(project), 'starting')
  })
})

describe('DELETE /api/projects/:projectId/environment', () => {
  it('deletes the environment and keeps the project and its files', async () => {
    const project = await newProject()
    project.workspace.files.set('src', { type: 'directory' })
    project.workspace.files.set('src/app.py', { type: 'file', content: 'x = 1\n' })

    const res = await deleteEnvironment(project)

    assert.equal(res.status, 204)
    assert.equal(await status(project), 'deleted')
    assert.equal(project.workspace.environment, 'deleted')
    assert.deepEqual([...project.workspace.files.keys()].sort(), ['main.py', 'src', 'src/app.py'])
    assert.deepEqual(workspaces.deleted, [], 'the whole workspace was deleted')
    assert.equal((await call(project.owner, 'GET', `/api/projects/${project.id}`)).status, 200)
  })

  it('makes file requests answer 503 until the next start', async () => {
    const project = await newProject()
    assert.equal((await deleteEnvironment(project)).status, 204)
    const res = await listRoot(project)
    assert.equal(res.status, 503)
    assert.equal((await res.json()).code, 'WORKSPACE_UNAVAILABLE')
  })

  it('can be called again', async () => {
    const project = await newProject()
    assert.equal((await deleteEnvironment(project)).status, 204)
    assert.equal((await deleteEnvironment(project)).status, 204)
  })

  it('answers 404 for someone else’s project and leaves it running', async () => {
    const project = await newProject()
    const res = await deleteEnvironment(project, await loggedIn())
    assert.equal(res.status, 404)
    assert.equal((await res.json()).code, 'PROJECT_NOT_FOUND')
    assert.equal(project.workspace.environment, 'running')
  })

  it('needs a logged-in user', async () => {
    const project = await newProject()
    assert.equal((await deleteEnvironment(project, null)).status, 401)
    assert.equal(project.workspace.environment, 'running')
  })

  it('answers 503 when workspace-manager can’t be reached', async () => {
    const project = await newProject()
    await workspaces.close()
    const res = await deleteEnvironment(project)
    assert.equal(res.status, 503)
    assert.equal((await res.json()).code, 'WORKSPACE_UNAVAILABLE')
  })

  it('answers 502 for another workspace-manager error', async () => {
    const project = await newProject()
    workspaces.failNext('DELETE', '/environment', 500)
    const res = await deleteEnvironment(project)
    assert.equal(res.status, 502)
    assert.equal((await res.json()).code, 'WORKSPACE_ERROR')
  })
})

describe('POST /api/projects/:projectId/environment/start', () => {
  it('creates a new environment with the same files after a delete', async () => {
    const project = await newProject()
    project.workspace.files.set('notite.txt', { type: 'file', content: 'rămân' })
    assert.equal((await deleteEnvironment(project)).status, 204)

    const res = await start(project)

    assert.equal(res.status, 200)
    assert.equal((await res.json()).status, 'running')
    assert.equal(await status(project), 'running')
    const list = await listRoot(project)
    assert.equal(list.status, 200)
    assert.deepEqual(
      (await list.json()).entries.map((e: { name: string }) => e.name),
      ['main.py', 'notite.txt'],
    )
  })

  it('reports starting while the new environment comes up', async () => {
    const project = await newProject()
    assert.equal((await deleteEnvironment(project)).status, 204)
    workspaces.startingRequests = 2
    const res = await start(project)
    assert.equal((await res.json()).status, 'starting')
  })

  it('answers 404 for someone else’s project', async () => {
    const project = await newProject()
    assert.equal((await deleteEnvironment(project)).status, 204)
    assert.equal((await start(project, await loggedIn())).status, 404)
    assert.equal(project.workspace.environment, 'deleted')
  })

  it('needs a logged-in user', async () => {
    const project = await newProject()
    assert.equal((await start(project, null)).status, 401)
  })
})

// US15 · Pornire și oprire mediu
describe('POST /api/projects/:projectId/environment/stop', () => {
  const stop = (project: TestProject, as: TestUser | null = project.owner) =>
    call(as, 'POST', `/api/projects/${project.id}/environment/stop`)

  it('stops the environment and keeps the files', async () => {
    const project = await newProject()
    project.workspace.files.set('notite.txt', { type: 'file', content: 'rămân' })

    const res = await stop(project)

    assert.equal(res.status, 200)
    assert.equal((await res.json()).status, 'stopped')
    assert.equal(await status(project), 'stopped')
    assert.equal(project.workspace.environment, 'stopped')
    assert.equal((await listRoot(project)).status, 503)
    assert.deepEqual([...project.workspace.files.keys()].sort(), ['main.py', 'notite.txt'])
  })

  it('starts again with the same files', async () => {
    const project = await newProject()
    assert.equal((await stop(project)).status, 200)
    assert.equal((await (await start(project)).json()).status, 'running')
    const list = await listRoot(project)
    assert.equal(list.status, 200)
    assert.deepEqual(
      (await list.json()).entries.map((e: { name: string }) => e.name),
      ['main.py'],
    )
  })

  it('can be called again on a stopped environment', async () => {
    const project = await newProject()
    assert.equal((await stop(project)).status, 200)
    const res = await stop(project)
    assert.equal(res.status, 200)
    assert.equal((await res.json()).status, 'stopped')
  })

  it('leaves a deleted environment deleted', async () => {
    const project = await newProject()
    assert.equal((await deleteEnvironment(project)).status, 204)
    const res = await stop(project)
    assert.equal(res.status, 200)
    assert.equal((await res.json()).status, 'deleted')
    assert.equal(project.workspace.environment, 'deleted')
  })

  it('answers 404 for someone else’s project and leaves it running', async () => {
    const project = await newProject()
    assert.equal((await stop(project, await loggedIn())).status, 404)
    assert.equal(project.workspace.environment, 'running')
  })

  it('needs a logged-in user', async () => {
    const project = await newProject()
    assert.equal((await stop(project, null)).status, 401)
  })

  it('answers 503 when workspace-manager can’t be reached', async () => {
    const project = await newProject()
    await workspaces.close()
    const res = await stop(project)
    assert.equal(res.status, 503)
    assert.equal((await res.json()).code, 'WORKSPACE_UNAVAILABLE')
  })
})
