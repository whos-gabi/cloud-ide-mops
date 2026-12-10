// Panoul de admin: utilizatori, sesiuni pe dispozitiv, workspace-uri (fără user story deocamdată)
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { after, before, describe, it } from 'node:test'
import { config } from '../src/config/config.js'
import { dataSource } from '../src/database/data-source.js'
import { Project } from '../src/models/project.model.js'
import { Session } from '../src/models/session.model.js'
import { User } from '../src/models/user.model.js'
import { adminService } from '../src/services/admin.service.js'
import { hashSessionToken } from '../src/utils/session-token.js'
import { setupDatabase, teardownDatabase, testEmail } from './helpers/database.js'
import { startFakeWorkspaceManager, type FakeWorkspace, type FakeWorkspaceManager } from './helpers/fake-workspace-manager.js'
import { getSetCookie, startServer, type TestServer } from './helpers/server.js'

const PASSWORD = 'parola-buna'
const TOKEN = 'test-workspace-manager-token'
const CHROME_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const SAFARI_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
const FORBIDDEN = { error: 'Only admins can do this.', code: 'FORBIDDEN' }

let server: TestServer
let workspaces: FakeWorkspaceManager
const savedConfig = { ...config.workspaceManager }

const users = () => dataSource.getRepository(User)
const sessions = () => dataSource.getRepository(Session)

interface TestUser {
  id: string
  email: string
  cookie: string
}

// The tag goes in the email, so a search finds only this test's accounts.
const newTag = () => randomUUID().slice(0, 8)
const taggedEmail = (tag: string) => `test-${tag}-${randomUUID()}@example.com`

async function logIn(email: string, userAgent = CHROME_MAC): Promise<string> {
  const res = await fetch(`${server.url}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': userAgent },
    body: JSON.stringify({ email, password: PASSWORD }),
  })
  assert.equal(res.status, 200)
  return `sid=${getSetCookie(res, 'sid')!.value}`
}

async function newUser({ admin = false, email = testEmail(), userAgent = CHROME_MAC } = {}): Promise<TestUser> {
  const res = await server.postJson('/api/auth/register', { email, password: PASSWORD })
  assert.equal(res.status, 201)
  const { user } = await res.json()
  if (admin) await users().update({ id: user.id }, { role: 'admin' })
  return { id: user.id, email, cookie: await logIn(email, userAgent) }
}

const sessionOf = (cookie: string) => sessions().findOneByOrFail({ tokenHash: hashSessionToken(cookie.slice('sid='.length)) })

const call = (as: TestUser | null, method: string, path: string, cookie = as?.cookie) =>
  fetch(`${server.url}${path}`, { method, headers: cookie ? { Cookie: cookie } : {} })

async function getJson(as: TestUser | null, path: string) {
  const res = await call(as, 'GET', path)
  return { status: res.status, body: await res.json() }
}

const me = (cookie: string) => call(null, 'GET', '/api/auth/me', cookie)

async function newProject(owner: TestUser, name: string): Promise<{ id: string; workspace: FakeWorkspace }> {
  const res = await fetch(`${server.url}/api/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: owner.cookie },
    body: JSON.stringify({ name, language: 'python' }),
  })
  assert.equal(res.status, 201)
  const { project } = await res.json()
  const row = await dataSource.getRepository(Project).findOneByOrFail({ id: project.id })
  return { id: project.id, workspace: workspaces.workspaces.get(row.workspaceId)! }
}

const expiredSession = (userId: string) =>
  sessions().save(
    sessions().create({
      tokenHash: randomBytes(32).toString('hex'),
      userId,
      expiresAt: new Date(Date.now() - 60_000),
      userAgent: CHROME_MAC,
    }),
  )

before(async () => {
  await setupDatabase()
  server = await startServer()
  workspaces = await startFakeWorkspaceManager({ token: TOKEN })
  Object.assign(config.workspaceManager, { url: workspaces.url, token: TOKEN, readyTimeoutMs: 1_000, retryIntervalMs: 10 })
})

after(async () => {
  Object.assign(config.workspaceManager, savedConfig)
  await workspaces.close()
  await server.close()
  await teardownDatabase()
})

describe('who can use /api/admin', () => {
  it('answers 401 without a session', async () => {
    const { status, body } = await getJson(null, '/api/admin/users')
    assert.equal(status, 401)
    assert.equal(body.code, 'UNAUTHENTICATED')
  })

  it('answers 403 on every route to a user who is not an admin, and does nothing', async () => {
    const user = await newUser()
    const { id: sessionId } = await sessionOf(user.cookie)
    const base = `/api/admin/users/${user.id}`
    const routes: [string, string][] = [
      ['GET', '/api/admin/users'],
      ['GET', base],
      ['GET', `${base}/sessions`],
      ['DELETE', `${base}/sessions/${sessionId}`],
      ['GET', `${base}/workspaces`],
      ['DELETE', `${base}/workspaces/${randomUUID()}`],
      ['DELETE', `${base}/workspaces/${randomUUID()}/environment`],
      ['DELETE', `${base}/workspaces/${randomUUID()}/share`],
    ]
    for (const [method, path] of routes) {
      const res = await call(user, method, path)
      assert.equal(res.status, 403, `${method} ${path}`)
      assert.deepEqual(await res.json(), FORBIDDEN)
    }
    assert.equal((await me(user.cookie)).status, 200, 'the session was revoked anyway')
  })

  it('sends the role with /api/auth/me, for the frontend', async () => {
    const admin = await newUser({ admin: true })
    const user = await newUser()
    assert.equal((await (await me(admin.cookie)).json()).user.role, 'admin')
    assert.equal((await (await me(user.cookie)).json()).user.role, 'user')
  })

  it('applies a role change on the next request, without logging in again', async () => {
    const user = await newUser()
    assert.equal((await call(user, 'GET', '/api/admin/users')).status, 403)
    await users().update({ id: user.id }, { role: 'admin' })
    assert.equal((await call(user, 'GET', '/api/admin/users')).status, 200)
    await users().update({ id: user.id }, { role: 'user' })
    assert.equal((await call(user, 'GET', '/api/admin/users')).status, 403)
  })
})

describe('GET /api/admin/users', () => {
  it('finds users by part of the email, ignoring letter case', async () => {
    const admin = await newUser({ admin: true })
    const tag = newTag()
    const first = await newUser({ email: taggedEmail(tag) })
    const second = await newUser({ email: taggedEmail(tag) })
    await newUser()

    const { status, body } = await getJson(admin, `/api/admin/users?search=${tag.toUpperCase()}`)

    assert.equal(status, 200)
    assert.equal(body.total, 2)
    assert.deepEqual(body.users.map((u: { email: string }) => u.email).sort(), [first.email, second.email].sort())
    assert.deepEqual(Object.keys(body.users[0]).sort(), ['activeSessions', 'createdAt', 'email', 'id', 'projects', 'role'])
  })

  it('returns pages of 20, newest accounts first', async () => {
    const admin = await newUser({ admin: true })
    const tag = newTag()
    await dataSource.query(
      `INSERT INTO "users" ("email", "passwordHash", "createdAt")
       SELECT 'test-' || $1 || '-' || i || '@example.com', 'scrypt$test', now() - i * interval '1 minute'
       FROM generate_series(1, 25) AS i`,
      [tag],
    )
    const email = (i: number) => `test-${tag}-${i}@example.com`

    const first = await getJson(admin, `/api/admin/users?search=${tag}`)
    assert.equal(first.body.total, 25)
    assert.equal(first.body.page, 1)
    assert.equal(first.body.pageSize, 20)
    assert.equal(first.body.users.length, 20)
    assert.equal(first.body.users[0].email, email(1))
    assert.equal(first.body.users[19].email, email(20))

    const second = await getJson(admin, `/api/admin/users?search=${tag}&page=2`)
    assert.deepEqual(
      second.body.users.map((u: { email: string }) => u.email),
      [21, 22, 23, 24, 25].map(email),
    )
  })

  it('matches % and _ in the search as themselves', async () => {
    const admin = await newUser({ admin: true })
    const tag = newTag()
    for (const email of [`test-${tag}-a_b@example.com`, `test-${tag}-axb@example.com`]) {
      await users().save(users().create({ email, passwordHash: 'scrypt$test' }))
    }

    const underscore = await getJson(admin, `/api/admin/users?search=${tag}-a_b`)
    assert.deepEqual(
      underscore.body.users.map((u: { email: string }) => u.email),
      [`test-${tag}-a_b@example.com`],
    )
    const percent = await getJson(admin, `/api/admin/users?search=${encodeURIComponent(`${tag}-%b`)}`)
    assert.equal(percent.body.total, 0)
  })

  it('rejects a page that is not a whole number from 1 up', async () => {
    const admin = await newUser({ admin: true })
    for (const page of ['0', '-1', '1.5', 'abc']) {
      const { status, body } = await getJson(admin, `/api/admin/users?page=${page}`)
      assert.equal(status, 400, page)
      assert.equal(body.code, 'VALIDATION_ERROR')
      assert.ok(body.fields.page, page)
    }
  })
})

describe('GET /api/admin/users/:userId', () => {
  it('returns the user with their active sessions and projects', async () => {
    const admin = await newUser({ admin: true })
    const user = await newUser()
    await logIn(user.email, SAFARI_IPHONE)
    await expiredSession(user.id)
    await dataSource
      .getRepository(Project)
      .save({ userId: user.id, name: 'Proiect', language: 'python', workspaceId: `ws-${randomUUID()}` })

    const { status, body } = await getJson(admin, `/api/admin/users/${user.id}`)

    assert.equal(status, 200)
    assert.equal(body.user.email, user.email)
    assert.equal(body.user.role, 'user')
    assert.equal(body.user.activeSessions, 2, 'the expired session is left out')
    assert.equal(body.user.projects, 1)
  })

  it('answers 404 for a user that does not exist, or an id that is not one', async () => {
    const admin = await newUser({ admin: true })
    for (const id of [randomUUID(), 'not-an-id']) {
      const { status, body } = await getJson(admin, `/api/admin/users/${id}`)
      assert.equal(status, 404, id)
      assert.equal(body.code, 'USER_NOT_FOUND')
    }
  })
})

describe('GET /api/admin/users/:userId/sessions', () => {
  it('lists active sessions by device, most recently used first', async () => {
    const admin = await newUser({ admin: true })
    const user = await newUser({ userAgent: CHROME_MAC })
    await logIn(user.email, SAFARI_IPHONE)
    await expiredSession(user.id)
    await dataSource.query(
      `UPDATE "sessions" SET "lastSeenAt" = now() - interval '1 hour' WHERE "userId" = $1 AND "userAgent" = $2`,
      [user.id, CHROME_MAC],
    )

    const { status, body } = await getJson(admin, `/api/admin/users/${user.id}/sessions`)

    assert.equal(status, 200)
    assert.deepEqual(
      body.sessions.map((s: { device: string }) => s.device),
      ['Safari on iOS', 'Chrome on macOS'],
    )
    assert.deepEqual(
      body.sessions.map((s: { current: boolean }) => s.current),
      [false, false],
    )
    assert.deepEqual(Object.keys(body.sessions[0]).sort(), [
      'createdAt',
      'current',
      'device',
      'expiresAt',
      'id',
      'lastSeenAt',
    ])
  })

  it('marks the admin’s own session as current', async () => {
    const admin = await newUser({ admin: true })
    const { body } = await getJson(admin, `/api/admin/users/${admin.id}/sessions`)
    assert.deepEqual(
      body.sessions.map((s: { current: boolean }) => s.current),
      [true],
    )
  })

  it('shows "Unknown device" for a session without a User-Agent', async () => {
    const admin = await newUser({ admin: true })
    const user = await newUser()
    await sessions().update({ userId: user.id }, { userAgent: null })
    const { body } = await getJson(admin, `/api/admin/users/${user.id}/sessions`)
    assert.equal(body.sessions[0].device, 'Unknown device')
  })

  it('saves the User-Agent at login, cut to 512 characters', async () => {
    const user = await newUser({ userAgent: `Mozilla/5.0 ${'x'.repeat(600)}` })
    const session = await sessionOf(user.cookie)
    assert.equal(session.userAgent?.length, 512)
  })
})

describe('DELETE /api/admin/users/:userId/sessions/:sessionId', () => {
  it('logs the user out on that device only', async () => {
    const admin = await newUser({ admin: true })
    const user = await newUser()
    const otherDevice = await logIn(user.email, SAFARI_IPHONE)
    const { id } = await sessionOf(user.cookie)

    const res = await call(admin, 'DELETE', `/api/admin/users/${user.id}/sessions/${id}`)

    assert.equal(res.status, 204)
    assert.equal((await me(user.cookie)).status, 401)
    assert.equal((await me(otherDevice)).status, 200)
  })

  it('answers 404 for a session that is gone, someone else’s, or not an id', async () => {
    const admin = await newUser({ admin: true })
    const user = await newUser()
    const other = await newUser()
    const { id: othersSession } = await sessionOf(other.cookie)

    for (const id of [othersSession, randomUUID(), 'not-an-id']) {
      const res = await call(admin, 'DELETE', `/api/admin/users/${user.id}/sessions/${id}`)
      assert.equal(res.status, 404, id)
      assert.equal((await res.json()).code, 'SESSION_NOT_FOUND')
    }
    assert.equal((await me(other.cookie)).status, 200)
  })
})

describe('GET /api/admin/users/:userId/workspaces', () => {
  it('lists the user’s projects with their environment status', async () => {
    const admin = await newUser({ admin: true })
    const user = await newUser()
    await newProject(user, 'Alpha site')
    const beta = await newProject(user, 'Beta API')
    beta.workspace.environment = 'deleted'

    const { status, body } = await getJson(admin, `/api/admin/users/${user.id}/workspaces`)

    assert.equal(status, 200)
    assert.deepEqual(
      Object.fromEntries(body.workspaces.map((w: { name: string; status: string }) => [w.name, w.status])),
      { 'Alpha site': 'running', 'Beta API': 'deleted' },
    )
    assert.deepEqual(Object.keys(body.workspaces[0]).sort(), [
      'createdAt',
      'id',
      'language',
      'name',
      'shareToken',
      'status',
      'updatedAt',
    ])
  })

  it('searches by project name, ignoring letter case', async () => {
    const admin = await newUser({ admin: true })
    const user = await newUser()
    await newProject(user, 'Alpha site')
    await newProject(user, 'Beta API')

    const { body } = await getJson(admin, `/api/admin/users/${user.id}/workspaces?search=ALPHA`)

    assert.deepEqual(
      body.workspaces.map((w: { name: string }) => w.name),
      ['Alpha site'],
    )
  })

  it('gives a null status, not an error, when workspace-manager can’t tell', async () => {
    const admin = await newUser({ admin: true })
    const user = await newUser()
    await newProject(user, 'Alpha site')
    workspaces.failNext('GET', '/status', 503)

    const { status, body } = await getJson(admin, `/api/admin/users/${user.id}/workspaces`)

    assert.equal(status, 200)
    assert.equal(body.workspaces[0].status, null)
  })
})

describe('DELETE /api/admin/users/:userId/workspaces/:projectId/environment', () => {
  it('deletes the environment and keeps the project and its files', async () => {
    const admin = await newUser({ admin: true })
    const user = await newUser()
    const project = await newProject(user, 'Alpha site')

    const res = await call(admin, 'DELETE', `/api/admin/users/${user.id}/workspaces/${project.id}/environment`)

    assert.equal(res.status, 204)
    assert.equal(project.workspace.environment, 'deleted')
    assert.ok(project.workspace.files.has('main.py'))
    assert.ok(await dataSource.getRepository(Project).findOneBy({ id: project.id }))
  })

  it('answers 404 for a project of another user', async () => {
    const admin = await newUser({ admin: true })
    const user = await newUser()
    const other = await newUser()
    const project = await newProject(other, 'Alpha site')

    const res = await call(admin, 'DELETE', `/api/admin/users/${user.id}/workspaces/${project.id}/environment`)

    assert.equal(res.status, 404)
    assert.equal((await res.json()).code, 'PROJECT_NOT_FOUND')
    assert.equal(project.workspace.environment, 'running')
  })
})

describe('DELETE /api/admin/users/:userId/workspaces/:projectId/share', () => {
  async function shared(owner: TestUser, name: string) {
    const project = await newProject(owner, name)
    const res = await call(owner, 'POST', `/api/projects/${project.id}/share`)
    const { shareToken, updatedAt } = (await res.json()).project
    return { ...project, shareToken: shareToken as string, updatedAt: updatedAt as string }
  }

  it('shows the admin the active link, then turns it off and keeps the project', async () => {
    const admin = await newUser({ admin: true })
    const user = await newUser()
    const project = await shared(user, 'Alpha site')
    const listed = (await getJson(admin, `/api/admin/users/${user.id}/workspaces`)).body.workspaces[0]
    assert.equal(listed.shareToken, project.shareToken)

    const res = await call(admin, 'DELETE', `/api/admin/users/${user.id}/workspaces/${project.id}/share`)

    assert.equal(res.status, 204)
    assert.equal((await call(null, 'GET', `/api/shared/${project.shareToken}`)).status, 404)
    const row = await dataSource.getRepository(Project).findOneByOrFail({ id: project.id })
    assert.equal(row.shareToken, null)
    assert.equal(row.updatedAt.toISOString(), project.updatedAt)
    assert.ok(project.workspace.files.has('main.py'))
  })

  it('lets the owner share again, with a new link', async () => {
    const admin = await newUser({ admin: true })
    const user = await newUser()
    const project = await shared(user, 'Alpha site')
    await call(admin, 'DELETE', `/api/admin/users/${user.id}/workspaces/${project.id}/share`)

    const res = await call(user, 'POST', `/api/projects/${project.id}/share`)

    const { shareToken } = (await res.json()).project
    assert.notEqual(shareToken, project.shareToken)
    assert.equal((await call(null, 'GET', `/api/shared/${shareToken}`)).status, 200)
  })

  it('answers 404 for a project of another user and leaves its link alone', async () => {
    const admin = await newUser({ admin: true })
    const user = await newUser()
    const other = await newUser()
    const project = await shared(other, 'Alpha site')

    const res = await call(admin, 'DELETE', `/api/admin/users/${user.id}/workspaces/${project.id}/share`)

    assert.equal(res.status, 404)
    assert.equal((await res.json()).code, 'PROJECT_NOT_FOUND')
    assert.equal((await call(null, 'GET', `/api/shared/${project.shareToken}`)).status, 200)
  })
})

describe('DELETE /api/admin/users/:userId/workspaces/:projectId', () => {
  it('deletes the project with its files and environment, so it leaves the user’s list', async () => {
    const admin = await newUser({ admin: true })
    const user = await newUser()
    const project = await newProject(user, 'Alpha site')
    const { workspaceId } = await dataSource.getRepository(Project).findOneByOrFail({ id: project.id })

    const res = await call(admin, 'DELETE', `/api/admin/users/${user.id}/workspaces/${project.id}`)

    assert.equal(res.status, 204)
    assert.equal(await dataSource.getRepository(Project).findOneBy({ id: project.id }), null)
    assert.ok(workspaces.deleted.includes(workspaceId), 'the workspace was not deleted')
    assert.deepEqual((await getJson(user, '/api/projects')).body.projects, [])
    assert.equal((await call(user, 'GET', `/api/projects/${project.id}`)).status, 404)
  })

  it('answers 404 for a project of another user and leaves it alone', async () => {
    const admin = await newUser({ admin: true })
    const user = await newUser()
    const other = await newUser()
    const project = await newProject(other, 'Alpha site')

    const res = await call(admin, 'DELETE', `/api/admin/users/${user.id}/workspaces/${project.id}`)

    assert.equal(res.status, 404)
    assert.equal((await res.json()).code, 'PROJECT_NOT_FOUND')
    assert.ok(await dataSource.getRepository(Project).findOneBy({ id: project.id }))
  })

  it('keeps the project when its workspace can’t be deleted, so it can be tried again', async () => {
    const admin = await newUser({ admin: true })
    const user = await newUser()
    const project = await newProject(user, 'Alpha site')
    const { workspaceId } = await dataSource.getRepository(Project).findOneByOrFail({ id: project.id })
    workspaces.failNext('DELETE', `/workspaces/${workspaceId}`, 503)

    const res = await call(admin, 'DELETE', `/api/admin/users/${user.id}/workspaces/${project.id}`)

    assert.equal(res.status, 503)
    assert.equal((await res.json()).code, 'WORKSPACE_UNAVAILABLE')
    assert.ok(await dataSource.getRepository(Project).findOneBy({ id: project.id }))
  })
})

describe('a session’s last activity', () => {
  it('is recorded when the session is used after a while', async () => {
    const user = await newUser()
    const { id } = await sessionOf(user.cookie)
    await dataSource.query(`UPDATE "sessions" SET "lastSeenAt" = now() - interval '10 minutes' WHERE "id" = $1`, [id])

    assert.equal((await me(user.cookie)).status, 200)

    const { lastSeenAt } = await sessions().findOneByOrFail({ id })
    assert.ok(Date.now() - lastSeenAt.getTime() < 60_000, `lastSeenAt is ${lastSeenAt.toISOString()}`)
  })

  it('is not written on every request', async () => {
    const user = await newUser()
    const { id } = await sessionOf(user.cookie)
    await dataSource.query(`UPDATE "sessions" SET "lastSeenAt" = now() - interval '1 minute' WHERE "id" = $1`, [id])
    const before = (await sessions().findOneByOrFail({ id })).lastSeenAt

    assert.equal((await me(user.cookie)).status, 200)

    assert.deepEqual((await sessions().findOneByOrFail({ id })).lastSeenAt, before)
  })
})

describe('admin:grant and admin:revoke', () => {
  it('give and take away the admin role by email, in any letter case', async () => {
    const user = await newUser()
    assert.equal(await adminService.setRole(`  ${user.email.toUpperCase()} `, 'admin'), true)
    assert.equal((await users().findOneByOrFail({ id: user.id })).role, 'admin')
    assert.equal(await adminService.setRole(user.email, 'user'), true)
    assert.equal((await users().findOneByOrFail({ id: user.id })).role, 'user')
  })

  it('say so when there is no such account', async () => {
    assert.equal(await adminService.setRole(testEmail(), 'admin'), false)
  })
})
