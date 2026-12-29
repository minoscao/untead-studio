import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { test } from 'node:test'
import { authenticate, customerRoute } from '../server/customer-auth.mjs'

const secret = () => randomBytes(24).toString('base64url')
const details = () => ({ name: 'Customer', email: 'tea+proof@example.org', password: secret() })
const send = (state, action, body, cookie, now) =>
  authenticate(state, { action, body, cookie, secure: true, now })
const cookieOf = (response) => response.setCookie.split(';')[0]
const routeOf = (cookie) => customerRoute({ action: 'session', cookie, secure: true })

test('customers have an independent authenticated session, even when an admin cookie is present', async () => {
  const state = {}
  const body = details()
  const response = await send(state, 'register', {
    ...body,
    name: ' Customer ',
    email: ' TEA+proof@Example.ORG ',
  })
  const cookie = cookieOf(response)
  assert.equal(response.changed, true)
  assert.match(response.user.id, /^[a-f0-9-]{36}$/)
  assert.deepEqual(response.user, { id: response.user.id, name: body.name, email: body.email })
  assert.match(cookie, /^__Host-untead_customer=[a-f0-9]{64}\.[\w-]{43}$/)
  for (const attr of ['Path=/', 'HttpOnly', 'SameSite=Strict', 'Secure', 'Max-Age=1209600'])
    assert.ok(response.setCookie.split('; ').includes(attr))
  const token = cookie.split('.')[1]
  assert.ok(!JSON.stringify(state).includes(body.password))
  assert.ok(!JSON.stringify(state).includes(token))
  assert.equal(routeOf(cookie), customerRoute({ action: 'login', body }))
  const admin = cookie.replace('untead_customer', 'untead_admin')
  for (const other of [undefined, admin, cookie + '; ' + cookie, 'untead_customer=bad']) {
    assert.equal(routeOf(other), null)
    assert.equal((await send(state, 'session', null, other)).user, null)
  }
  assert.deepEqual((await send(state, 'session', null, admin + '; ' + cookie)).user, response.user)
  assert.equal((await authenticate(state, { action: 'session', cookie, secure: false })).user, null)
  const another = customerRoute({ action: 'login', body: { email: 'other@example.org' } })
  const mismatched = cookie.replace(routeOf(cookie), another)
  assert.equal((await send(state, 'session', null, mismatched)).user, null)
  assert.equal((await send(state, 'session', null, cookie.replace(token, secret()))).user, null)
})

test('invalid input, duplicate registration and failed authentication cannot modify an existing customer', async () => {
  const state = {}
  const body = details()
  for (const [overrides, code] of [
    [{ email: 'bad address' }, 'invalid_email'],
    [{ email: 'a'.repeat(250) + '@example.org' }, 'invalid_email'],
    [{ name: '   ' }, 'invalid_name'],
    [{ name: 'N'.repeat(101) }, 'invalid_name'],
    [{ password: 'a'.repeat(11) }, 'invalid_password'],
    [{ password: 'a'.repeat(129) }, 'invalid_password'],
    [{ password: '\ud800'.repeat(12) }, 'invalid_password'],
  ]) {
    await assert.rejects(send(state, 'register', { ...body, ...overrides }), { status: 400, code })
  }
  assert.deepEqual(state, {})
  await send(state, 'register', body)
  const original = structuredClone(state)
  await assert.rejects(send(state, 'register', { ...body, password: secret() }), {
    status: 409,
    code: 'email_in_use',
  })
  for (const [account, input] of [
    [{}, body],
    [state, { ...body, email: 'other@example.org' }],
    [state, { ...body, password: secret() }],
  ]) {
    await assert.rejects(send(account, 'login', input), { status: 401, code: 'invalid_credentials' })
  }
  assert.deepEqual(state, original)
  const second = {}
  await send(second, 'register', { ...body, email: 'other@example.org' })
  assert.notEqual(state.credential.salt, second.credential.salt)
  assert.notEqual(state.credential.hash, second.credential.hash)
})

test('changing a password invalidates all prior devices and rotates the current session', async () => {
  const state = {}
  const body = details()
  const first = cookieOf(await send(state, 'register', body))
  const second = cookieOf(await send(state, 'login', body))
  const change = { currentPassword: body.password, password: secret() }
  const original = structuredClone(state)
  await assert.rejects(send(state, 'password', change), { status: 401, code: 'unauthorized' })
  await assert.rejects(send(state, 'password', { ...change, currentPassword: secret() }, first), {
    status: 401,
    code: 'invalid_current_password',
  })
  await assert.rejects(send(state, 'password', { ...change, password: body.password }, first), {
    status: 400,
    code: 'same_password',
  })
  assert.deepEqual(state, original)
  const next = cookieOf(await send(state, 'password', change, second))
  assert.notEqual(state.credential.salt, original.credential.salt)
  for (const old of [first, second]) assert.equal((await send(state, 'session', null, old)).user, null)
  assert.deepEqual((await send(state, 'session', null, next)).user, original.user)
  await assert.rejects(send(state, 'login', body), { status: 401, code: 'invalid_credentials' })
  assert.deepEqual((await send(state, 'login', { ...body, password: change.password })).user, original.user)
})

test('sign out revokes only the current device, and sessions expire after fourteen days', async () => {
  const state = {}
  const body = details()
  const now = Date.now()
  const first = cookieOf(await send(state, 'register', body, null, now))
  const second = cookieOf(await send(state, 'login', body, null, now))
  const logout = await send(state, 'logout', null, first, now)
  assert.ok(logout.changed)
  assert.match(logout.setCookie, /Max-Age=0/)
  assert.equal((await send(state, 'session', null, first, now)).user, null)
  const end = now + 14 * 24 * 3600000
  assert.deepEqual((await send(state, 'session', null, second, end - 1)).user, state.user)
  assert.equal((await send(state, 'session', null, second, end)).user, null)
  const local = await authenticate(state, { action: 'login', body, now: end, secure: false })
  assert.match(local.setCookie, /^untead_customer=/)
  assert.equal(routeOf(cookieOf(local)), null)
  assert.equal(state.sessions.length, 1)
})
