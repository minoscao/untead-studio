import { chromium } from 'playwright'
import { mkdtemp, rm, readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { once } from 'node:events'

// Optional argument: path to an unpacked copy of the v1 project.
const freshID = process.argv.includes('--fresh-id')
const baseline = process.argv.slice(2).find((arg) => arg !== '--fresh-id')
const root = resolve(baseline || '.')
const { createOrderServer } = await import(pathToFileURL(join(root, 'server.mjs')))
const scratch = await mkdtemp(join(tmpdir(), 'untead-orders-review-'))
const ordersDir = join(scratch, 'orders')
const server = await createOrderServer({ ordersDir, distDir: process.env.ORDER_TEST_DIST })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(9000)
  await page.goto('http://127.0.0.1:' + server.address().port)
  const click = (label) => page.getByRole('button', { name: label, exact: true }).first().click()
  const upload = (name) =>
    page.locator('input[type=file]').setInputFiles({ name, mimeType: 'image/png', buffer: logo })
  const logo = await readFile(join(root, 'public/images/logo.png'))
  await click('Upload artwork')
  await upload('used.png')
  await page.getByText('used.png', { exact: true }).first().waitFor()
  await upload('discarded.png')
  await page.getByText('discarded.png', { exact: true }).first().waitFor()
  await click('Delete layer')
  await click('Preview')
  await click('Request a quote')
  const requests = []
  await page.route('**/api/orders', async (route) => {
    const sent = route.request().postDataJSON()
    requests.push(sent)
    if (requests.length === 1) {
      // Process the order normally. Simulate losing the response only after the commit.
      const response = await route.fetch()
      assert.equal(response.status(), 201)
      await route.abort('failed')
    } else {
      if (!baseline) assert.deepEqual(sent, requests[0])
      // Ablate only idempotency. Keep every other byte of the retried request identical.
      if (freshID) sent.requestId = crypto.randomUUID()
      await route.continue({ postData: JSON.stringify(sent) })
    }
  })
  async function submit() {
    await page.locator('input[name=name]').fill('Order test')
    await page.locator('input[name=email]').fill('order@example.org')
    await page.locator('input[name=postcode]').fill('3000')
    await click('Save quote request')
  }
  await submit()
  await page.locator('.checkout-form [role=alert]').waitFor()
  await click('Cancel')
  await click('Request a quote')
  const restored = (await page.locator('input[name=email]').inputValue()) === 'order@example.org'
  await submit()
  await page.locator('.checkout-success').waitFor()
  const ids = await readdir(ordersDir)
  const order = JSON.parse(await readFile(join(ordersDir, ids[0], 'order.json')))
  const result = {
    imageLayers: order.design.faces.flatMap((f) =>
      f.layers.filter((a) => a.type === 'image').map((a) => a.file),
    ),
    sent: requests[0].files.map((f) => f.name),
    saved: order.files.map((f) => f.name),
    requests: requests.length,
    distinctRequestIDs: new Set(requests.map((r) => r.requestId)).size,
    orders: ids.length,
    restored,
  }
  console.log(result)
  if (!baseline) {
    assert.deepEqual(result, {
      imageLayers: ['used.png'],
      sent: ['used.png'],
      saved: ['used.png'],
      requests: 2,
      distinctRequestIDs: freshID ? 2 : 1,
      orders: freshID ? 2 : 1,
      restored: true,
    })
    assert.deepEqual(await readFile(join(ordersDir, ids[0], order.files[0].storedAs)), logo)
  }
} finally {
  await browser.close()
  server.close()
  await once(server, 'close')
  await rm(scratch, { recursive: true, force: true })
}
