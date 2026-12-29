import { listen } from './listen.mjs'
import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { mkdtemp, mkdir, rm, writeFile, readFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { createOrderServer } from '../server.mjs'
import { makeDesign } from '../src/data.js'
import { orderPayload } from '../src/order.js'

const preview =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO1NnGQAAAAASUVORK5CYII='
const d = makeDesign('tent')
const contact = { name: 'Test', email: 'test@example.org', postcode: '3000', date: '2030-11-23' }
const image = { type: 'image', file: '商标.png', page: 1, x: 30, y: 22, size: 10, angle: 0 }
d.faces[0].layers.push(image)
d.files.push({ name: image.file, data: preview, pages: 1, page: 1, width: 1, height: 1 })
const order = orderPayload(d, contact, preview)

async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(), 'untead-test-'))
  const ordersDir = join(dir, 'orders')
  const distDir = join(dir, 'dist')
  await mkdir(distDir)
  await writeFile(join(distDir, 'index.html'), 'Test page')
  const server = await createOrderServer({ ordersDir, distDir })
  await listen(server)
  t.after(async () => {
    server.close()
    await once(server, 'close')
    await rm(dir, { recursive: true, force: true })
  })
  const base = 'http://127.0.0.1:' + server.address().port
  const post = (body, headers = {}) =>
    fetch(base + '/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ ...order, ...body }),
    })
  return { ordersDir, base, post }
}

test('serves the app, saves uploads and their original names, keeps order records private', async (t) => {
  const { ordersDir, base, post } = await setup(t)
  assert.equal(await (await fetch(base + '/')).text(), 'Test page')
  assert.equal((await fetch(base + '/api/orders')).status, 405)
  const res = await post({})
  assert.equal(res.status, 201)
  const { id, createdAt } = await res.json()
  const folder = join(ordersDir, id)
  const record = JSON.parse(await readFile(join(folder, 'order.json')))
  assert.equal(record.createdAt, createdAt)
  assert.equal(record.files[0].name, image.file)
  assert.equal(record.design.quantity, 2000)
  for (const file of ['artwork-1.png', 'preview.png']) {
    assert.equal((await readFile(join(folder, file))).toString('base64'), preview.split(',')[1])
  }
  for (const path of ['/orders/' + id + '/order.json', '/api/orders/' + id, '/server.mjs']) {
    assert.equal((await fetch(base + path)).status, 404)
  }
  assert.equal((await fetch(base + '/..%2forders%2f' + id + '%2forder.json')).status, 400)
})

test('concurrent submissions are idempotent and changed content cannot overwrite an order', async (t) => {
  const { post, ordersDir } = await setup(t)
  const receipts = await Promise.all(
    Array.from({ length: 4 }, async () => {
      const res = await post({})
      assert.equal(res.status, 201)
      return res.json()
    }),
  )
  for (const receipt of receipts) assert.deepEqual(receipt, receipts[0])
  assert.equal((await post({ contact: { ...contact, postcode: '3051' } })).status, 409)
  assert.deepEqual(await readdir(ordersDir), [receipts[0].id])
  assert.equal((await post(orderPayload(makeDesign('tent'), contact, preview))).status, 201)
  assert.equal((await readdir(ordersDir)).length, 2)
})

test('rejects invalid orders, unsafe names, wrong formats, oversized uploads and foreign origins', async (t) => {
  const { ordersDir, post } = await setup(t)
  for (const body of [
    { requestId: '../x' },
    { contact: { ...order.contact, name: ' ' } },
    { contact: { ...order.contact, email: 'x' } },
    { contact: { ...order.contact, date: '2029-02-29' } },
    { design: { ...order.design, product: 'hotel' } },
    { design: { ...order.design, paper: '300' } },
    { design: { ...order.design, quantity: 999 } },
    { design: { ...order.design, quantity: 1000.5 } },
    { design: { ...order.design, flavour: 'retired' } },
    { design: { ...order.design, colour: 'retired' } },
    { design: { ...order.design, faces: [] } },
    { design: { ...order.design, faces: [{ ...d.faces[0], motif: 'unknown' }, d.faces[1]] } },
    { design: { ...order.design, files: [] } },
    { design: { ...order.design, faces: [{ ...d.faces[0], layers: [{ ...image, page: 2 }] }, d.faces[1]] } },
    orderPayload(makeDesign('tent', 0, true), contact, preview),
    { files: [] },
    { files: [order.files[0], order.files[0]] },
    { files: [{ name: 'wrong.png', data: preview }] },
    { files: [{ name: '../../a.png', data: preview }] },
    { files: [{ name: 'a.pdf', data: preview.replace('image/png', 'application/pdf') }] },
    { files: Array(4).fill(order.files[0]) },
    { preview: 'data:image/png;base64,QQ==' },
  ]) {
    const res = await post(body)
    assert.equal(res.status, 400)
    assert.ok((await res.json()).error)
  }
  assert.equal((await post({}, { Origin: 'https://other.example' })).status, 403)
  assert.equal((await post({}, { 'Content-Type': 'text/plain' })).status, 415)
  assert.equal(
    (await post({ files: [{ name: 'file.png', data: preview + 'A'.repeat(16 * 1024 * 1024) }] })).status,
    413,
  )
  await assert.rejects(readdir(ordersDir), { code: 'ENOENT' })
})

test('order snapshot uses selected layers once and preserves selected pages', async (t) => {
  const { post, ordersDir } = await setup(t)
  const design = structuredClone(d)
  design.faces[1].layers.push(image)
  design.files.push({ ...d.files[0], name: 'unused.png' })
  const body = orderPayload(design, contact, preview)
  assert.equal(JSON.stringify(body).includes('unused.png'), false)
  assert.equal(body.files.length, 1)
  assert.equal(design.files.length, 2)
  const { id } = await (await post(body)).json()
  const record = JSON.parse(await readFile(join(ordersDir, id, 'order.json')))
  assert.equal(record.files.length, 1)
  assert.equal(record.design.faces[1].layers.at(-1).file, record.files[0].name)
})

test('saved quantities, pricing and dimensions follow catalogue for every format', async (t) => {
  const { post, ordersDir } = await setup(t)
  for (const [product, panelCount] of [
    ['tent', 2],
    ['door', 2],
    ['flat', 2],
    ['hang', 2],
    ['fold', 4],
    ['gift', 2],
  ]) {
    const body = orderPayload(makeDesign(product), contact, preview)
    assert.equal((await post({ ...body, expectedTotal: 'obsolete' })).status, 409)
    assert.equal((await post({ ...body, expectedTotal: undefined })).status, 409)
    const response = await post(body)
    assert.equal(response.status, 201)
    const { id } = await response.json()
    const { design } = JSON.parse(await readFile(join(ordersDir, id, 'order.json')))
    assert.equal(design.indicativeAUD.total, null)
    assert.equal(design.inventory.strips, product === 'gift' ? 5000 : 2000)
    assert.equal(design.inventory.status, 'unchecked')
    assert.equal(design.sku, [product, 300, design.flavour, design.colour].join('.'))
    assert.equal(design.panels.length, panelCount)
    assert.equal(design.specifications.capsulesPerUnit, product === 'gift' ? 15 : 3)
  }
})
