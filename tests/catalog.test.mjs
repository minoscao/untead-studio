import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { checkRequest, control, publicCatalog } from '../server/catalog.mjs'

const sku = 'fold.400.lemon.teal'
const prices = {
  [sku]: [
    [1000, 927],
    [8200, 619],
  ],
}
const stock = { 'lemon.teal': 75321, 'lemon.grey': 0 }
const costs = { lemon: 819 }
const firstEdit = { revision: 0, prices, stock, costs }

async function fixture() {
  const records = new Map()
  const store = {
    get: (name) => structuredClone(records.get(name)),
    put: (name, data) => records.set(name, structuredClone(data)),
  }
  const key = randomBytes(32).toString('base64url')
  const ownerHash = createHash('sha256').update(key).digest('hex')
  const call = (path, cookie, body) => control(store, { path, cookie, body, ownerHash, secure: true })
  const login = await call('/api/admin/login', null, { key })
  const owner = login.setCookie.split(';')[0]
  const save = (body) => call('/api/admin/save', owner, body)
  return { call, owner, save }
}

test('the public catalogue discloses only sell prices and coarse availability', async () => {
  const { call, owner, save } = await fixture()
  assert.deepEqual((await call('/api/catalog')).result, { prices: {}, availability: {} })
  await call('/api/admin/invite', owner, { name: 'Test operator' })
  const { result } = await save(firstEdit)
  assert.equal(result.revision, 1)
  assert.deepEqual(result.stock, stock)
  assert.deepEqual(result.costs, costs)
  assert.equal(result.members.length, 1)
  const projected = { prices, availability: { 'lemon.teal': 'available', 'lemon.grey': 'empty' } }
  assert.deepEqual(publicCatalog(result), projected)
  for (const cookie of [undefined, owner])
    assert.deepEqual(await call('/api/catalog', cookie), { result: projected })
  const cleared = await save({
    revision: 1,
    stock: { 'lemon.teal': null },
    costs: { lemon: null },
    prices: { [sku]: [] },
  })
  assert.deepEqual(cleared.result.costs, {})
  assert.deepEqual(cleared.result.stock, { 'lemon.grey': 0 })
  assert.deepEqual((await call('/api/catalog')).result, {
    prices: {},
    availability: { 'lemon.grey': 'empty' },
  })
})

test('catalogue changes share a single revision and a failed batch writes nothing', async () => {
  const { call, owner, save } = await fixture()
  const saved = (await save(firstEdit)).result
  const next = { revision: 1, costs: { rose: 731 }, prices: { [sku]: [[2222, 812]] } }
  await assert.rejects(save({ ...next, stock: { 'rose.white': 937, 'rose.grey': -1 } }), { status: 400 })
  assert.deepEqual((await call('/api/admin', owner)).result, saved)
  const updated = (await save(next)).result
  assert.equal(updated.revision, 2)
  assert.deepEqual(updated.costs, { ...costs, rose: 731 })
  assert.deepEqual(updated.prices, next.prices)
  assert.deepEqual(updated.stock, stock)
  await assert.rejects(save({ revision: 1, stock }), { status: 409 })
  assert.deepEqual((await call('/api/admin', owner)).result, updated)
})

test('only known catalogue keys, integer cents, ordered tiers and whole strips are accepted', async () => {
  const { call, owner, save } = await fixture()
  const invalid = [
    {},
    { members: {} },
    { prices: {} },
    { stock: [] },
    { costs: { missing: null } },
    { costs: { 'lemon.grey': 34 } },
    { costs: { lemon: -5 } },
    { costs: { lemon: 1.2 } },
    { stock: { 'missing.grey': 20 } },
    { stock: { 'lemon.turquoise': 20 } },
    ...[
      'unknown.400.lemon.teal',
      'fold.350.lemon.teal',
      'fold.400.mix.teal',
      'fold.400.lemon.missing',
      'fold.400.lemon.teal.extra',
    ].map((k) => ({ prices: { [k]: [[1000, 910]] } })),
    ...[-1, 1.5, '1000', true, 1_000_000_001].map((v) => ({ stock: { 'lemon.teal': v } })),
    ...[
      false,
      {},
      [[999, 600]],
      [[1000, 0]],
      [[1000, -1]],
      [[1000, 31.9]],
      [[1000, '700']],
      [[1000, 123, 456]],
      [
        [1000, 800],
        [1000, 600],
      ],
      [
        [2000, 750],
        [1000, 800],
      ],
      Array.from({ length: 21 }, (_, i) => [1000 + i, 969 - i]),
    ].map((rows) => ({ prices: { [sku]: rows } })),
  ]
  for (const change of invalid) await assert.rejects(save({ revision: 0, ...change }), { status: 400 })
  assert.equal((await call('/api/admin', owner)).result.revision, 0)
})

test('visitors cannot read or edit the private catalogue; revocation also closes existing editor sessions', async () => {
  const { call, owner } = await fixture()
  await assert.rejects(call('/api/admin'), { status: 401 })
  await assert.rejects(call('/api/admin/save', null, firstEdit), { status: 401 })
  const invite = (await call('/api/admin/invite', owner, { name: 'Editor' })).result
  const body = { token: invite.inviteToken }
  const accepted = await call('/api/admin/accept', null, body)
  const editor = accepted.setCookie.split(';')[0]
  await assert.rejects(call('/api/admin/accept', null, body), { status: 401 })
  const saved = (await call('/api/admin/save', editor, firstEdit)).result
  assert.equal(saved.user.role, 'editor')
  assert.deepEqual(saved.costs, costs)
  for (const field of ['members', 'inviteToken', 'accessKey', 'sessions', 'setCookie'])
    assert.ok(!(field in saved))
  await assert.rejects(call('/api/admin/invite', editor, { name: 'Another' }), { status: 403 })
  await call('/api/admin/revoke', owner, { id: saved.user.id })
  await assert.rejects(call('/api/admin', editor), { status: 401 })
  await assert.rejects(call('/api/admin/save', editor, { revision: 1, stock }), { status: 401 })
  await assert.rejects(call('/api/admin/login', null, { key: accepted.result.accessKey }), { status: 401 })
  assert.equal((await call('/api/admin', owner)).result.revision, 1)
  assert.deepEqual((await call('/api/admin/logout', owner, {})).result, { user: null })
})

test('the catalogue request boundary restricts writes to same-origin JSON POSTs', () => {
  const site = 'https://example.org'
  const check = (path, method, origin = site, type = 'application/json; charset=utf-8') =>
    checkRequest(path, method, origin, site, type)
  check('/api/catalog', 'GET')
  check('/api/admin', 'GET')
  check('/api/admin/save', 'POST')
  assert.throws(() => check('/api/admin/unknown', 'GET'), { status: 404 })
  assert.throws(() => check('/api/catalog', 'POST'), { status: 405 })
  assert.throws(() => check('/api/admin/save', 'GET'), { status: 405 })
  assert.throws(() => check('/api/admin/login', 'POST', null), { status: 403 })
  assert.throws(() => check('/api/admin/save', 'POST', 'https://other.example.org'), { status: 403 })
  assert.throws(() => check('/api/admin/save', 'POST', site, 'text/plain'), { status: 415 })
})
