import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { access } from '../server/access.mjs'

const hour = 3_600_000
const key = () => randomBytes(32).toString('base64url')
const digest = (text) => createHash('sha256').update(text).digest('hex')
const cookie = (result) => result.setCookie.split(';')[0]

function fixture() {
  const owner = key()
  const state = {}
  const defaults = { secure: true, ownerHash: digest(owner), now: 1_800_000_000_000 }
  const call = (op, body, header, options) =>
    access(state, { ...defaults, path: '/api/admin/' + op, body, cookie: header, ...options })
  return { state, defaults, owner, call }
}

test('admin access fails closed without an owner, key or active session', () => {
  const { state, owner, call } = fixture()
  for (const ownerHash of ['', null, undefined, 'not a digest'])
    assert.throws(() => call('login', { key: owner }, null, { ownerHash }), { status: 401 })
  for (const invalid of [null, {}, { key: {} }, { key: key() }, { key: digest(owner) }])
    assert.throws(() => call('login', invalid), { status: 401 })
  for (const op of ['session', 'save', 'invite', 'revoke'])
    assert.throws(() => call(op, { role: 'owner' }, '__Host-untead_admin=' + owner), { status: 401 })
  assert.deepEqual(state, {})
})

test('production sessions are host-only, expire on time and stop working after logout or key rotation', () => {
  const { state, owner, defaults, call } = fixture()
  const login = call('login', { key: owner })
  assert.equal(login.user.role, 'owner')
  assert.deepEqual(login.members, [])
  assert.equal(login.changed, true)
  assert.match(login.setCookie, /^__Host-untead_admin=[\w-]{43};/)
  for (const attr of ['Path=/', 'HttpOnly', 'SameSite=Strict', 'Max-Age=43200', 'Secure'])
    assert.ok(login.setCookie.split('; ').includes(attr))
  assert.doesNotMatch(login.setCookie, /Domain=/i)
  const sid = cookie(login)
  assert.ok(!JSON.stringify(state).includes(sid.split('=')[1]))
  const snapshot = structuredClone(state)
  const expiry = defaults.now + 12 * hour
  const session = call('session', {}, 'a=1; ' + sid + '; b=2', { now: expiry - 1 })
  assert.equal(session.changed, undefined)
  assert.deepEqual(session.user, login.user)
  assert.throws(() => call('save', {}, sid, { now: expiry }), { status: 401 })
  assert.throws(() => call('save', {}, sid, { ownerHash: digest(key()) }), { status: 401 })
  assert.throws(() => call('save', {}, sid + '; ' + sid), { status: 401 })
  assert.throws(() => call('save', {}, sid, { secure: false }), { status: 401 })
  assert.deepEqual(state, snapshot)
  const logout = call('logout', {}, sid)
  assert.equal(logout.user, null)
  assert.match(logout.setCookie, /Max-Age=0/)
  assert.equal(logout.changed, true)
  assert.throws(() => call('save', {}, sid), { status: 401 })
  assert.equal(call('logout', {}, sid).changed, undefined)
  const local = call('login', { key: owner }, '', { secure: false })
  assert.doesNotMatch(local.setCookie, /Secure|__Host-/)
  assert.equal(call('session', {}, cookie(local), { secure: false }).user.role, 'owner')
})

test('only the owner can invite or revoke, and an invitation cannot be used as a key or redeemed twice', () => {
  const { state, owner, defaults, call } = fixture()
  const admin = cookie(call('login', { key: owner }))
  for (const name of ['  ', 'x'.repeat(65), null, {}, 'bad\0name'])
    assert.throws(() => call('invite', { name }, admin), { status: 400 })
  const invite = call('invite', { name: '  运营 A  ' }, admin)
  const token = invite.inviteToken
  const member = invite.members[0]
  assert.equal(member.status, 'pending')
  assert.equal(member.expiresAt, defaults.now + 48 * hour)
  assert.equal(member.name, '运营 A')
  assert.equal(invite.changed, true)
  assert.throws(() => call('login', { key: token }), { status: 401 })
  assert.throws(() => call('accept', { token: owner }), { status: 401 })
  const accepted = call('accept', { token, role: 'owner' })
  assert.equal(accepted.changed, true)
  assert.equal(accepted.user.id, member.id)
  assert.equal(accepted.user.role, 'editor')
  assert.ok(!accepted.members)
  assert.match(accepted.accessKey, /^[\w-]{43}$/)
  assert.throws(() => call('accept', { token }), { status: 401 })
  const next = call('login', { key: accepted.accessKey })
  assert.equal(next.accessKey, undefined)
  const roster = call('session', {}, admin).members
  assert.equal(roster[0].status, 'active')
  assert.deepEqual(Object.keys(roster[0]).sort(), ['createdAt', 'id', 'name', 'status'])
  for (const value of [owner, accepted.accessKey, token, cookie(accepted).split('=')[1]])
    assert.ok(!JSON.stringify(state).includes(value))
  const editor = cookie(accepted)
  assert.equal(call('save', {}, editor).user.role, 'editor')
  assert.throws(() => call('invite', { name: 'B' }, editor), { status: 403 })
  assert.throws(() => call('revoke', { id: member.id }, editor), { status: 403 })
  assert.throws(() => call('revoke', { id: 'owner' }, admin), { status: 404 })
  assert.deepEqual(call('revoke', { id: member.id }, admin).members, [])
  assert.throws(() => call('save', {}, editor), { status: 401 })
  assert.throws(() => call('save', {}, cookie(next)), { status: 401 })
  assert.throws(() => call('login', { key: accepted.accessKey }), { status: 401 })
})

test('expired and revoked invitations cannot be accepted', () => {
  const { owner, defaults, call } = fixture()
  const admin = cookie(call('login', { key: owner }))
  const first = call('invite', { name: 'A' }, admin)
  call('revoke', { id: first.members[0].id }, admin)
  assert.throws(() => call('accept', { token: first.inviteToken }), { status: 401 })
  const second = call('invite', { name: 'B' }, admin)
  const later = { now: defaults.now + 48 * hour }
  assert.throws(() => call('accept', { token: second.inviteToken }, '', later), { status: 401 })
  assert.equal(call('login', { key: owner }, '', later).members[0].status, 'expired')
})

test('the session limit is per member and a fresh login rotates the browser cookie', () => {
  const { owner, call } = fixture()
  const admin = cookie(call('login', { key: owner }))
  const { inviteToken } = call('invite', { name: '运营组' }, admin)
  const first = call('accept', { token: inviteToken })
  const editorKey = { key: first.accessKey }
  const replacement = cookie(call('login', editorKey, cookie(first)))
  assert.throws(() => call('save', {}, cookie(first)), { status: 401 })
  for (let i = 0; i < 7; i++) call('login', editorKey)
  assert.equal(call('session', {}, replacement).user.role, 'editor')
  call('login', editorKey)
  assert.throws(() => call('save', {}, replacement), { status: 401 })
  assert.equal(call('session', {}, admin).user.role, 'owner')
})
