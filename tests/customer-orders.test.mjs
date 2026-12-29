import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createOrderServer } from '../server.mjs'
import { makeDesign } from '../src/data.js'
import { orderPayload } from '../src/order.js'
import { listen } from './listen.mjs'

const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO1NnGQAAAAASUVORK5CYII='
const contact = { name: 'Sample team', email: 'team@example.org', postcode: '3000' }
const history = '/api/customer/orders'
const secret = () => randomBytes(32).toString('base64url')

function quote(customerId, reorderOf, quantity = 2000, catalog) {
  const design = makeDesign('tent')
  design.quantity = quantity
  design.reorderOf = reorderOf
  design.files.push({ name: 'Logo.png', data: png, pages: 1, page: 1, width: 1, height: 1 })
  design.faces[0].layers.push({ type: 'image', file: 'Logo.png', page: 1, x: 40, y: 15, size: 7, angle: 0 })
  return orderPayload(design, contact, png, catalog, customerId)
}

async function site(t) {
  const ordersDir = await mkdtemp(join(tmpdir(), 'untead-history-'))
  const key = secret()
  const ownerHash = createHash('sha256').update(key).digest('hex')
  const server = await createOrderServer({ ordersDir, ownerHash })
  await listen(server)
  t.after(async () => {
    server.close()
    await once(server, 'close')
    await rm(ordersDir, { recursive: true, force: true })
  })
  const origin = 'http://127.0.0.1:' + server.address().port
  const request = async (path, cookie = '', body, status = 200) => {
    const response = await fetch(origin + path, {
      method: body ? 'POST' : 'GET',
      headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    })
    assert.equal(response.status, status, path + ' returned ' + response.status)
    assert.match(response.headers.get('cache-control'), /no-store/)
    return response
  }
  const start = async (path, body) => {
    const r = await request(path, '', body)
    const cookie = r.headers.get('set-cookie').split(';')[0]
    return { cookie, user: (await r.json()).user }
  }
  const register = (email) =>
    start('/api/customer/register', { name: 'Studio QA', email, password: secret() })
  const submit = async (cookie, body, status = 201) =>
    (await request('/api/orders', cookie, body, status)).json()
  const list = async (cookie) => (await (await request(history, cookie)).json()).orders
  const detail = async (cookie, id) => (await (await request(history + '/' + id, cookie)).json()).order
  return {
    ordersDir,
    request,
    register,
    submit,
    list,
    detail,
    owner: () => start('/api/admin/login', { key }),
  }
}

test('an order belongs to its authenticated customer, never to a matching contact or administrator', async (t) => {
  const { ordersDir, request, register, submit, list, detail, owner } = await site(t)
  const guest = await submit('', quote(null))
  const a = await register('first@example.org')
  const input = quote(a.user.id)
  const [receipt, retry] = await Promise.all([submit(a.cookie, input), submit(a.cookie, input)])
  assert.deepEqual(receipt, retry)
  const rows = await list(a.cookie)
  assert.deepEqual(
    rows.map((o) => o.id),
    [receipt.id],
  )
  assert.equal(rows[0].contact, undefined)
  assert.equal(rows[0].design.faces, undefined)
  const order = await detail(a.cookie, receipt.id)
  assert.equal(order.contact.email, contact.email)
  assert.deepEqual(order.design.faces, input.design.faces)
  assert.equal(order.files[0].name, 'Logo.png')
  for (const key of ['customerId', 'requestId', 'fingerprint']) assert.equal(order[key], undefined)
  assert.equal(order.design.inventory, undefined)

  const b = await register(contact.email)
  const admin = await owner()
  assert.deepEqual(await list(b.cookie), [])
  await request('/api/admin', a.cookie, undefined, 401)
  await request(history, admin.cookie, undefined, 401)
  await request(history + '/' + guest.id, b.cookie, undefined, 404)
  const path = history + '/' + receipt.id
  for (const file of ['preview.png', 'artwork-1.png']) {
    const url = path + '/files/' + file
    const successful = await request(url, a.cookie)
    assert.equal(successful.headers.get('content-type'), 'image/png')
    assert.equal(successful.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(Buffer.from(await successful.arrayBuffer()).toString('base64'), png.split(',')[1])
    await request(url, b.cookie, undefined, 404)
    await request(url, admin.cookie, undefined, 401)
  }
  await request(path, b.cookie, undefined, 404)
  await request(path, '', undefined, 401)
  await request(path + '/files/artwork-2.png', a.cookie, undefined, 404)
  await submit(b.cookie, quote(b.user.id, receipt.id), 404)
  await submit(b.cookie, quote(a.user.id), 401)
  await submit(b.cookie, quote(b.user.id, guest.id), 404)
  await submit('', quote(null, receipt.id), 401)
  await submit(a.cookie, quote(a.user.id, 'bogus-id'), 400)
  assert.equal((await list(a.cookie)).length, 1)
  assert.deepEqual(await list(b.cookie), [])
  assert.equal((await readdir(ordersDir)).filter((name) => name.startsWith('UT-')).length, 2)
})

test('reorder creates a separate repriced order and preserves the original snapshot', async (t) => {
  const { register, owner, request, submit, detail, list } = await site(t)
  const a = await register(contact.email)
  const initial = await submit(a.cookie, quote(a.user.id))
  const original = await detail(a.cookie, initial.id)
  const admin = await owner()
  const prices = {
    [original.design.sku]: [
      [1000, 321],
      [5000, 178],
    ],
  }
  await request('/api/admin/save', admin.cookie, { revision: 0, prices })
  await submit(a.cookie, quote(a.user.id, initial.id, 5000), 409)
  const resubmitted = await submit(a.cookie, quote(a.user.id, initial.id, 5000, { prices }))
  assert.notEqual(resubmitted.id, initial.id)
  const copy = await detail(a.cookie, resubmitted.id)
  assert.equal(copy.reorderOf, initial.id)
  assert.equal(copy.design.quantity, 5000)
  assert.equal(copy.design.indicativeAUD.totalCents, 890000)
  assert.deepEqual(await detail(a.cookie, initial.id), original)
  assert.deepEqual(
    (await list(a.cookie)).map((o) => o.id),
    [copy.id, initial.id],
  )
})

test('an expired checkout cannot create a guest order or bind a reorder', async (t) => {
  const { register, request, submit, ordersDir } = await site(t)
  const a = await register(contact.email)
  const first = await submit(a.cookie, quote(a.user.id))
  const stale = quote(a.user.id, first.id)
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 15 * 86400000 })
  await request(history, a.cookie, undefined, 401)
  await submit(a.cookie, stale, 401)
  await submit(a.cookie, quote(a.user.id), 401)
  assert.deepEqual(
    (await readdir(ordersDir)).filter((n) => n.startsWith('UT-')),
    [first.id],
  )
})

test('history controls isolate the session and the original order reference', async (t) => {
  const { register, submit, detail, list } = await site(t)
  const a = await register(contact.email)
  const original = await submit(a.cookie, quote(a.user.id))
  const body = quote(a.user.id, original.id)
  // Hold design and contacts fixed. Remove just the authenticated session.
  await submit('', body, 401)
  const repeat = await submit(a.cookie, body)
  // A fresh submission with identical contents alone must never imply a reorder.
  const { reorderOf, ...withoutReference } = body
  const independent = await submit(a.cookie, { ...withoutReference, requestId: randomUUID() })
  assert.equal((await detail(a.cookie, repeat.id)).reorderOf, original.id)
  assert.equal((await detail(a.cookie, independent.id)).reorderOf, undefined)
  assert.equal((await list(a.cookie)).length, 3)
})
