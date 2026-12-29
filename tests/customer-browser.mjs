// Local only. Point LOCAL_WORKER at a disposable Wrangler dev server to test the Worker build.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createOrderServer } from '../server.mjs'
import { listen } from './listen.mjs'

const worker = process.env.LOCAL_WORKER
if (worker && !/^http:\/\/127\.0\.0\.1:\d{1,5}\/?$/.test(worker))
  throw new Error('LOCAL_WORKER must be a loopback URL such as http://127.0.0.1:8796')

const name = 'Studio Customer'
const email = 'studio-' + randomUUID() + '@example.org'
const password = randomUUID()
const filename = 'customer-logo.png'
const logo = await readFile('public/images/logo.png')
const button = (scope, name) => scope.getByRole('button', { name, exact: true }).first()
const field = (form, name) => form.locator('[name="' + name + '"]')
const orderPath = (id) => '/api/customer/orders/' + id
const card = (page, id) => page.locator('.order-list li').filter({ hasText: id })
const details = (page) => page.getByRole('dialog', { name: 'Order details' })

async function login(page, register = false) {
  const form = page.locator('.account-form')
  if (register) {
    await button(form, 'Create account').click()
    await field(form, 'name').fill(name)
  }
  await field(form, 'email').fill(email)
  await field(form, 'password').fill(password)
  await button(form, register ? 'Create account' : 'Sign in').click()
  await form.waitFor({ state: 'hidden' })
}

async function checkout(page, register = false) {
  await button(page, 'Preview').click()
  await button(page, 'Request a quote').click()
  const form = page.locator('.checkout-details')
  if (register) {
    await form.locator('.checkout-login').click()
    await login(page, true)
    await field(form, 'postcode').fill('3000')
    await field(form, 'company').fill('Tea Studio')
  }
  for (const [key, expected] of Object.entries({ name, email, postcode: '3000', company: 'Tea Studio' })) {
    assert.equal(await field(form, key).inputValue(), expected, 'Prefilled ' + key)
  }
  assert.ok((await page.locator('.checkout-summary').innerText()).includes(filename))
  const [response] = await Promise.all([
    page.waitForResponse('**/api/orders', { timeout: 60000 }),
    button(form, worker ? 'Submit request' : 'Save quote request').click(),
  ])
  if (!response.ok())
    assert.fail(
      'Order submission returned ' + response.status() + ' ' + (await response.text()).slice(0, 300),
    )
  const receipt = page.locator('.checkout-success')
  const id = await receipt.locator('strong').innerText()
  assert.match(id, /^UT-[A-F0-9]{16}$/)
  await receipt.locator('a[href="/account"]').click()
  await card(page, id).waitFor()
  return id
}

async function checkHistory(page, first, second) {
  await card(page, second).waitFor()
  assert.equal(await page.locator('.order-list li').count(), 2)
  assert.match(await card(page, first).innerText(), /3,550 strips/)
  assert.match(await card(page, second).innerText(), /8,250 strips/)
  await button(card(page, second), 'Order details').click()
  const detail = details(page)
  await detail.getByText(first, { exact: true }).waitFor()
  await detail.getByText(filename, { exact: true }).waitFor()
  await detail.locator('img').evaluate((image) => image.decode())
  await button(detail, 'Close').click()
}

async function run(browser, base) {
  const errors = []
  const posts = []
  const open = async (mobile = false) => {
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile: mobile,
      hasTouch: mobile,
      serviceWorkers: 'block',
    })
    const page = await context.newPage()
    page.setDefaultTimeout(15000)
    page.on('pageerror', (error) => errors.push(error.message))
    await page.route('**/*', (route) => {
      const local = new URL(route.request().url()).origin === base
      return local ? route.continue() : route.abort()
    })
    page.on('request', (request) => {
      if (request.url() === base + '/api/orders' && request.method() === 'POST')
        posts.push(request.postDataJSON())
    })
    await page.goto(base + (mobile ? '/account' : '/'))
    return page
  }

  const page = await open()
  const get = (path) => page.request.get(base + path, { maxRedirects: 0 })
  await button(page, 'Upload artwork').click()
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: filename, mimeType: 'image/png', buffer: logo })
  await page.getByText(filename, { exact: true }).first().waitFor()
  await button(page, 'Product').click()
  const quantity = page.locator('.tool-panel input[type=number]')
  await quantity.fill('3550')
  await button(page, '400 gsm').click()
  const first = await checkout(page, true)
  assert.equal((await get('/api/admin')).status(), 401)
  assert.equal(await page.locator('.order-list li').count(), 1)
  await button(card(page, first), 'Order details').click()
  const detail = details(page)
  await detail.getByText(email, { exact: true }).waitFor()
  await detail.getByText(filename, { exact: true }).waitFor()
  const original = await (await get(orderPath(first))).json()
  const attachment = orderPath(first) + '/files/artwork-1.png'
  const download = page.waitForResponse(base + attachment)
  await button(detail, 'Reorder').click()
  assert.deepEqual(await (await download).body(), logo)
  await button(page, 'Product').click()
  assert.equal(await quantity.inputValue(), '3550')
  assert.equal(await button(page, '400 gsm').getAttribute('aria-pressed'), 'true')
  assert.equal(posts.length, 1, 'Opening a copy must not place another order')
  await quantity.fill('8250')
  const second = await checkout(page)
  assert.notEqual(first, second)
  assert.equal(posts.length, 2)
  assert.equal(posts[1].reorderOf, first)
  assert.notEqual(posts[1].design.id, posts[0].design.id)
  assert.deepEqual(posts[1].files, posts[0].files)
  assert.deepEqual(await (await get(orderPath(first))).json(), original)
  await checkHistory(page, first, second)
  const anotherTab = await page.context().newPage()
  await anotherTab.goto(base + '/account')
  await card(anotherTab, second).waitFor()
  await page.bringToFront()
  await button(page, 'Sign out').click()
  await anotherTab.locator('.account-form').waitFor()
  await anotherTab.close()
  await page.locator('.account-form').waitFor()
  assert.equal((await get(attachment)).status(), 401)
  assert.equal((await get('/api/customer/orders')).status(), 401)
  await page.goto(base)
  await button(page, 'My designs').click()
  await page.getByText('No saved designs yet').waitFor()
  await page.close()

  // A fresh browser profile cannot see drafts, cookies or cached artwork from the desktop.
  const mobile = await open(true)
  await login(mobile)
  await checkHistory(mobile, first, second)
  assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
  console.log(
    'Customer account passed: checkout registration, private artwork, editable reorder, sign out and mobile sign-in.',
  )
}

let scratch, server, browser
try {
  if (!worker) {
    scratch = await mkdtemp(join(tmpdir(), 'untead-customer-'))
    server = await createOrderServer({ ordersDir: join(scratch, 'orders') })
    await listen(server)
  }
  const base = worker ? new URL(worker).origin : 'http://127.0.0.1:' + server.address().port
  browser = await chromium.launch({ channel: 'chrome' })
  await run(browser, base)
} finally {
  await browser?.close()
  if (server) await new Promise((resolve) => server.close(resolve))
  if (scratch) await rm(scratch, { recursive: true, force: true })
}
