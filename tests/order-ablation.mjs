import { listen } from './listen.mjs'
// Each experiment runs a fresh copy of the current modules in an OS temporary directory.
// A changed source marker fails the test instead of silently testing an unchanged control.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { makeDesign, productIds, price } from '../src/data.js'

const dataUrl = new URL('../src/data.js', import.meta.url).href
const originalOrder = (await readFile(new URL('../src/order.js', import.meta.url), 'utf8')).replace(
  "'./data.js'",
  "'" + dataUrl + "'",
)
const originalParser = (await readFile(new URL('../server/order.mjs', import.meta.url), 'utf8'))
  .replace("'../src/data.js'", "'" + dataUrl + "'")
  .replace("'../src/order.js'", "'./order.mjs'")
const server = (await readFile(new URL('../server.mjs', import.meta.url), 'utf8'))
  .replace("'./server/order.mjs'", "'./parser.mjs'")
  .replaceAll("'./server/", "'" + new URL('../server/', import.meta.url).href)
const contact = { name: 'Test', email: 'test@example.org', postcode: '3000' }
const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO1NnGQAAAAASUVORK5CYII='
const sample = makeDesign('tent')
sample.files = ['used.png', 'discarded.png'].map((name) => ({
  name,
  data: png,
  page: 1,
  pages: 1,
  width: 1,
  height: 1,
}))
sample.faces[0].layers.push({ type: 'image', file: 'used.png', page: 1, x: 22, y: 22, size: 15, angle: 0 })

async function run(t, marker, replacement) {
  const dir = await mkdtemp(join(tmpdir(), 'untead-condition-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const change = (source) => (marker ? source.replace(marker, replacement) : source)
  const order = change(originalOrder),
    parser = change(originalParser)
  if (marker) assert.equal(Number(order !== originalOrder) + Number(parser !== originalParser), 1)
  await writeFile(join(dir, 'order.mjs'), order)
  await writeFile(join(dir, 'parser.mjs'), parser)
  await writeFile(join(dir, 'server.mjs'), server)
  const { orderPayload } = await import(pathToFileURL(join(dir, 'order.mjs')))
  const { createOrderServer } = await import(pathToFileURL(join(dir, 'server.mjs')))
  const app = await createOrderServer()
  await listen(app)
  try {
    const post = (payload) =>
      fetch('http://127.0.0.1:' + app.address().port + '/api/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      })
    const make = () => orderPayload(sample, contact, png)
    const selected = make()
    const submitted = selected.files.length
    const firstStatus = (await post(selected)).status
    // All other cases hold the clients' file list constant, even without library filtering.
    const valid = () => orderPayload({ ...sample, files: sample.files.slice(0, 1) }, contact, png)
    const missing = valid(),
      extra = valid(),
      wrongName = valid(),
      wrongPage = valid()
    missing.files = []
    extra.files.push({ name: 'unused.png', data: png })
    wrongName.files[0].name = 'unrelated.png'
    wrongPage.design.faces = structuredClone(wrongPage.design.faces)
    wrongPage.design.faces[0].layers.at(-1).page = 2
    const invalid = [missing, extra, wrongName, wrongPage]
    const mismatched = (await Promise.all(invalid.map(post))).filter((r) => r.ok).length
    const large = valid()
    large.design.faces = structuredClone(large.design.faces)
    large.design.faces[0].layers.push({ type: 'text', text: '茶'.repeat(350_000) })
    const multibyteStatus = (await post(large)).status
    let acceptedStale = 0,
      correct = 0
    for (const product of productIds) {
      const design = makeDesign(product)
      const stale = orderPayload(design, contact, png)
      stale.expectedTotal = 'obsolete rate'
      if ((await post(stale)).ok) acceptedStale++
      const normal = orderPayload(design, contact, png)
      const res = await post(normal)
      assert.equal(res.status, 201)
      const { id } = await res.json()
      const saved = JSON.parse(await readFile(join(dir, 'orders', id, 'order.json'), 'utf8'))
      if (
        saved.design.indicativeAUD?.totalCents === price(design).totalCents &&
        saved.design.panels?.length === design.faces.length
      )
        correct++
    }
    return { submitted, firstStatus, mismatched, multibyteStatus, acceptedStale, correct }
  } finally {
    app.close()
    await once(app, 'close')
  }
}

test('order processing, one mechanism removed per comparison', async (t) => {
  const control = await run(t)
  assert.deepEqual(control, {
    submitted: 1,
    firstStatus: 201,
    mismatched: 0,
    multibyteStatus: 413,
    acceptedStale: 0,
    correct: 6,
  })
  const results = { control }
  for (const [name, marker, replacement, diff] of [
    [
      'no client filter',
      'const originals = orderFiles(d)',
      'const originals = d.files',
      { submitted: 2, firstStatus: 400 },
    ],
    ['no attachment check', '  checkArtwork(design, originals)', '', { mismatched: 4 }],
    [
      'count code units',
      "Buffer.byteLength(designJSON, 'utf8')",
      'designJSON.length',
      { multibyteStatus: 201 },
    ],
    ['no estimate comparison', 'expected === facts.indicativeAUD.totalCents', 'true', { acceptedStale: 6 }],
    ['no catalogue snapshot', 'design: { ...design, ...facts }', 'design', { correct: 0 }],
  ]) {
    results[name] = await run(t, marker, replacement)
    assert.deepEqual(results[name], { ...control, ...diff }, name)
  }
  console.table(results)
})
