// US06 · Redenumire și ștergere proiect
import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { config } from '../src/config/config.js'
import { dataSource } from '../src/database/data-source.js'
import { Project } from '../src/models/project.model.js'
import { setupDatabase, teardownDatabase, testEmail } from './helpers/database.js'
import { startFakeWorkspaceManager, type FakeWorkspaceManager } from './helpers/fake-workspace-manager.js'
import { getSetCookie, startServer, type TestServer } from './helpers/server.js'

const PASSWORD = 'parola-buna'
const TOKEN = 'test-workspace-manager-token'
const TAKEN = {
  error: 'Ai deja un proiect cu acest nume.',
  code: 'PROJECT_NAME_TAKEN',
  fields: { name: 'Ai deja un proiect cu acest nume.' },
}
const NOT_FOUND = { error: 'Proiectul nu există.', code: 'PROJECT_NOT_FOUND' }

let server: TestServer
let workspaces: FakeWorkspaceManager
const savedConfig = { ...config.workspaceManager }

interface TestUser {
  id: string
  cookie: string
}

interface TestProject {
  id: string
  name: string
  updatedAt: string
  workspaceId: string
  owner: TestUser
}

async function loggedIn(): Promise<TestUser> {
  const email = testEmail()
  assert.equal((await server.postJson('/api/auth/register', { email, password: PASSWORD })).status, 201)
  const res = await server.postJson('/api/auth/login', { email, password: PASSWORD })
  assert.equal(res.status, 200)
  const { user } = await res.json()
  return { id: user.id, cookie: `sid=${getSetCookie(res, 'sid')!.value}` }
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

async function newProject(owner?: TestUser, name = `Proiect ${Math.random()}`): Promise<TestProject> {
  owner ??= await loggedIn()
  const res = await call(owner, 'POST', '/api/projects', { name, language: 'python' })
  assert.equal(res.status, 201)
  const { project } = await res.json()
  const row = await dataSource.getRepository(Project).findOneByOrFail({ id: project.id })
  return { ...project, workspaceId: row.workspaceId, owner }
}

const rename = (project: TestProject, body: unknown, as: TestUser | null = project.owner) =>
  call(as, 'PATCH', `/api/projects/${project.id}`, body)
const remove = (project: TestProject, as: TestUser | null = project.owner) =>
  call(as, 'DELETE', `/api/projects/${project.id}`)
const row = (project: TestProject) => dataSource.getRepository(Project).findOneBy({ id: project.id })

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

describe('PATCH /api/projects/:projectId', () => {
  it('renames the project and keeps its files and workspace', async () => {
    const project = await newProject()

    const res = await rename(project, { name: '  Tema 2  ' })

    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.project.id, project.id)
    assert.equal(body.project.name, 'Tema 2')
    assert.ok(body.project.updatedAt > project.updatedAt, 'updatedAt did not move forward')
    assert.equal((await row(project))?.name, 'Tema 2')
    assert.deepEqual([...workspaces.workspaces.get(project.workspaceId)!.files.keys()], ['main.py'])
  })

  it('shows the new name in the project list', async () => {
    const project = await newProject()
    assert.equal((await rename(project, { name: 'Redenumit' })).status, 200)
    const { projects } = await (await call(project.owner, 'GET', '/api/projects')).json()
    assert.deepEqual(
      projects.map((p: { name: string }) => p.name),
      ['Redenumit'],
    )
  })

  it('refuses a name the user already has, ignoring letter case and spaces', async () => {
    const owner = await loggedIn()
    await newProject(owner, 'Tema 1')
    const project = await newProject(owner, 'Tema 2')

    const res = await rename(project, { name: ' TEMA 1 ' })

    assert.equal(res.status, 409)
    assert.deepEqual(await res.json(), TAKEN)
    assert.equal((await row(project))?.name, 'Tema 2')
  })

  it('lets a project keep its own name or change only its letter case', async () => {
    const project = await newProject(undefined, 'Tema')
    assert.equal((await rename(project, { name: 'Tema' })).status, 200)
    const res = await rename(project, { name: 'TEMA' })
    assert.equal(res.status, 200)
    assert.equal((await res.json()).project.name, 'TEMA')
  })

  it('allows a name another user has', async () => {
    await newProject(undefined, 'Comun')
    const project = await newProject()
    assert.equal((await rename(project, { name: 'Comun' })).status, 200)
  })

  const invalid: { body: unknown; message: string }[] = [
    { body: {}, message: 'Introdu numele proiectului.' },
    { body: { name: '   ' }, message: 'Introdu numele proiectului.' },
    { body: { name: 'a'.repeat(101) }, message: 'Numele poate avea cel mult 100 de caractere.' },
    { body: { name: 'Tem​ă' }, message: 'Numele nu poate conține caractere de control sau invizibile.' },
  ]
  for (const { body, message } of invalid) {
    it(`refuses ${JSON.stringify(body).slice(0, 40)} like at creation`, async () => {
      const project = await newProject()
      const res = await rename(project, body)
      assert.equal(res.status, 400)
      const json = await res.json()
      assert.equal(json.code, 'VALIDATION_ERROR')
      assert.equal(json.fields.name, message)
      assert.equal((await row(project))?.name, project.name)
    })
  }

  it('answers 404 for someone else’s project and leaves it alone', async () => {
    const project = await newProject()
    const res = await rename(project, { name: 'Furat' }, await loggedIn())
    assert.equal(res.status, 404)
    assert.deepEqual(await res.json(), NOT_FOUND)
    assert.equal((await row(project))?.name, project.name)
  })

  it('needs a logged-in user', async () => {
    const project = await newProject()
    assert.equal((await rename(project, { name: 'x' }, null)).status, 401)
  })
})

describe('DELETE /api/projects/:projectId', () => {
  it('deletes the project, its files and its workspace', async () => {
    const project = await newProject()

    const res = await remove(project)

    assert.equal(res.status, 204)
    assert.equal(await row(project), null)
    assert.deepEqual(workspaces.deleted, [project.workspaceId])
    assert.equal(workspaces.workspaces.has(project.workspaceId), false)
    assert.equal((await call(project.owner, 'GET', `/api/projects/${project.id}`)).status, 404)
    assert.deepEqual((await (await call(project.owner, 'GET', '/api/projects')).json()).projects, [])
  })

  it('frees the name for a new project', async () => {
    const project = await newProject(undefined, 'Refolosit')
    assert.equal((await remove(project)).status, 204)
    assert.equal((await call(project.owner, 'POST', '/api/projects', { name: 'Refolosit', language: 'java' })).status, 201)
  })

  it('keeps the project when its workspace can’t be deleted, so it can be tried again', async () => {
    const project = await newProject()
    workspaces.failNext('DELETE', `/workspaces/${project.workspaceId}`, 500)

    const res = await remove(project)

    assert.equal(res.status, 503)
    assert.equal((await res.json()).code, 'WORKSPACE_UNAVAILABLE')
    assert.ok(await row(project))
    assert.equal((await remove(project)).status, 204)
    assert.equal(await row(project), null)
  })

  it('answers 404 for someone else’s project and leaves it alone', async () => {
    const project = await newProject()
    const res = await remove(project, await loggedIn())
    assert.equal(res.status, 404)
    assert.deepEqual(await res.json(), NOT_FOUND)
    assert.ok(await row(project))
    assert.deepEqual(workspaces.deleted, [])
  })

  it('answers 404 the second time', async () => {
    const project = await newProject()
    assert.equal((await remove(project)).status, 204)
    assert.equal((await remove(project)).status, 404)
  })

  it('needs a logged-in user', async () => {
    const project = await newProject()
    assert.equal((await remove(project, null)).status, 401)
    assert.ok(await row(project))
  })
})
