// US19 · Generare link de partajare, US20 · Revocare link de partajare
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

let server: TestServer
let workspaces: FakeWorkspaceManager
const savedConfig = { ...config.workspaceManager }

interface TestUser {
  cookie: string
}

interface TestProject {
  id: string
  name: string
  updatedAt: string
  owner: TestUser
}

async function loggedIn(): Promise<TestUser> {
  const email = testEmail()
  assert.equal((await server.postJson('/api/auth/register', { email, password: PASSWORD })).status, 201)
  const res = await server.postJson('/api/auth/login', { email, password: PASSWORD })
  assert.equal(res.status, 200)
  return { cookie: `sid=${getSetCookie(res, 'sid')!.value}` }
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

async function newProject(owner?: TestUser): Promise<TestProject> {
  owner ??= await loggedIn()
  const res = await call(owner, 'POST', '/api/projects', { name: `Proiect ${Math.random()}`, language: 'python' })
  assert.equal(res.status, 201)
  const { project } = await res.json()
  return { ...project, owner }
}

async function share(project: TestProject, as: TestUser | null = project.owner) {
  const res = await call(as, 'POST', `/api/projects/${project.id}/share`)
  return { status: res.status, body: await res.json() }
}

async function revoke(project: TestProject, as: TestUser | null = project.owner) {
  const res = await call(as, 'DELETE', `/api/projects/${project.id}/share`)
  return { status: res.status, body: await res.json() }
}

const openShared = (token: string) => call(null, 'GET', `/api/shared/${encodeURIComponent(token)}`)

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
  Object.assign(config.workspaceManager, {
    url: workspaces.url,
    token: TOKEN,
    readyTimeoutMs: 1_000,
    retryIntervalMs: 10,
  })
})

afterEach(() => workspaces.close())

describe('POST /api/projects/:projectId/share', () => {
  it('gives the owner a link with a long random token', async () => {
    const owner = await loggedIn()
    const first = await share(await newProject(owner))
    const second = await share(await newProject(owner))

    assert.equal(first.status, 200)
    assert.match(first.body.project.shareToken, /^[A-Za-z0-9_-]{32}$/)
    assert.notEqual(first.body.project.shareToken, second.body.project.shareToken)
  })

  it('returns the same link when the project is shared again', async () => {
    const project = await newProject()
    const first = await share(project)
    const again = await share(project)

    assert.equal(again.status, 200)
    assert.equal(again.body.project.shareToken, first.body.project.shareToken)
    assert.equal((await openShared(first.body.project.shareToken)).status, 200)
  })

  it('does not count as an edit of the project', async () => {
    const owner = await loggedIn()
    const older = await newProject(owner)
    const newer = await newProject(owner)

    const { body } = await share(older)

    assert.equal(body.project.updatedAt, older.updatedAt)
    const { projects } = await (await call(owner, 'GET', '/api/projects')).json()
    assert.deepEqual(
      projects.map((p: { id: string }) => p.id),
      [newer.id, older.id],
    )
  })

  it('works only for the owner', async () => {
    const project = await newProject()

    assert.equal((await share(project, null)).status, 401)
    assert.equal((await share(project, await loggedIn())).status, 404)
    const row = await dataSource.getRepository(Project).findOneByOrFail({ id: project.id })
    assert.equal(row.shareToken, null)
  })
})

describe('DELETE /api/projects/:projectId/share', () => {
  it('turns the link off, and sharing again gives a different one', async () => {
    const project = await newProject()
    const old = (await share(project)).body.project.shareToken

    const revoked = await revoke(project)

    assert.equal(revoked.status, 200)
    assert.equal(revoked.body.project.shareToken, null)
    assert.equal((await openShared(old)).status, 404)
    const fresh = (await share(project)).body.project.shareToken
    assert.notEqual(fresh, old)
    assert.equal((await openShared(fresh)).status, 200)
    assert.equal((await openShared(old)).status, 404)
  })

  it('does not count as an edit of the project', async () => {
    const project = await newProject()
    await share(project)

    const { body } = await revoke(project)

    assert.equal(body.project.updatedAt, project.updatedAt)
  })

  it('does nothing when the project is not shared', async () => {
    const project = await newProject()

    const { status, body } = await revoke(project)

    assert.equal(status, 200)
    assert.equal(body.project.shareToken, null)
  })

  it('works only for the owner', async () => {
    const project = await newProject()
    const token = (await share(project)).body.project.shareToken

    assert.equal((await revoke(project, null)).status, 401)
    assert.equal((await revoke(project, await loggedIn())).status, 404)
    assert.equal((await openShared(token)).status, 200)
  })
})

describe('GET /api/shared/:token', () => {
  it('shows the project to anyone with the link', async () => {
    const project = await newProject()
    const { body } = await share(project)

    const res = await openShared(body.project.shareToken)

    assert.equal(res.status, 200)
    assert.equal((await res.json()).project.name, project.name)
  })

  it('answers 404 for a token that does not exist', async () => {
    assert.equal((await openShared('nu-exista')).status, 404)
    assert.equal((await openShared('a'.repeat(200))).status, 404)
  })
})
