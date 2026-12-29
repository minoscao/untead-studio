// Exercise only the local Wrangler instance. Never submit these fixtures to production.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { makeDesign } from '../src/data.js'
import { orderPayload } from '../src/order.js'

const origin = 'http://127.0.0.1:8796'
const endpoint = origin + '/api/orders'
const logo = await readFile(new URL('../public/images/logo.png', import.meta.url))
const png = 'data:image/png;base64,' + logo.toString('base64')
const design = makeDesign('tent')
design.files = [{ name: 'logo.png', page: 1, pages: 1, data: png }]
design.faces[0].layers.push({ type: 'image', file: 'logo.png', page: 1, x: 22, y: 22, size: 15, angle: 0 })
const body = orderPayload(design, { name: 'Test', email: 'test@example.org', postcode: '3000' }, png)
const post = (payload, from = origin) =>
  fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: from },
    body: JSON.stringify(payload),
  })

assert.match(await (await fetch(origin)).text(), /<title>untea’d/)
assert.equal((await fetch(endpoint)).status, 405)
assert.equal((await post(body, 'https://example.org')).status, 403)
assert.equal((await post({})).status, 400)
assert.equal((await post({ ...body, expectedTotal: '0' })).status, 409)
const receipts = await Promise.all([post(body), post(body)])
for (const response of receipts) assert.equal(response.status, 201, await response.clone().text())
const first = await receipts[0].json()
assert.match(first.id, /^UT-[A-F0-9]{16}$/)
assert.deepEqual(await receipts[1].json(), first)
assert.equal((await post({ ...body, contact: { ...body.contact, name: 'Other' } })).status, 409)
assert.equal((await fetch(origin + '/orders/' + first.id + '/order.json')).status, 404)
console.log('Local Worker checks passed', first.id)
