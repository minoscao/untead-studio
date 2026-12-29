import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createOrderServer } from '../server.mjs'
import { listen } from './listen.mjs'

async function checkEntrances(page, base, mobile) {
  const customer = mobile ? '客户登录' : 'Customer sign in'
  const admin = mobile ? '管理员登录' : 'Admin sign in'
  const activate = (element) => (mobile ? element.tap() : element.click())
  const trigger = page.locator('.customer-link')
  const menu = page.locator('.account-menu')
  const roles = page.locator('.login-roles')
  const link = (scope, name) => scope.getByRole('link', { name, exact: true })
  const checkRole = async (path, label) => {
    await page.locator('form').getByRole('heading', { name: label, exact: true }).waitFor()
    assert.equal(page.url(), base + path)
    assert.equal(await roles.locator('a[aria-current="page"]').getAttribute('href'), path)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }

  await page.goto(base)
  if (mobile) {
    await activate(page.locator('.lang > button'))
    await activate(page.getByRole('button', { name: '简体中文' }))
  }
  await activate(trigger)
  assert.equal(await link(menu, customer).getAttribute('href'), '/account')
  assert.equal(await link(menu, admin).getAttribute('href'), '/admin')
  const box = await menu.boundingBox()
  assert.ok(box.x >= 0 && box.x + box.width <= page.viewportSize().width + 1)
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'hidden' })
  assert.equal(await trigger.getAttribute('aria-expanded'), 'false')

  await activate(trigger)
  await activate(link(menu, mobile ? customer : admin))
  if (mobile) await activate(link(roles, admin))
  await checkRole('/admin', admin)
  assert.equal(await page.locator('.ops-login form input').count(), 1)
  assert.equal(await page.locator('[name=adminKey][type=password]').count(), 1)
  assert.equal(await page.locator('.account-switch').count(), 0)
  await activate(link(roles, customer))
  await checkRole('/account', customer)
  assert.equal(await page.locator('input[type=email], input[name=password]').count(), 2)
  assert.equal(await page.locator('[name=adminKey]').count(), 0)
  await activate(page.locator('.account-switch button'))
  await page.locator('input[name=name]').waitFor()
}

// Exercise both sessions in a single browser profile, including logout in each direction.
async function checkSessions(page, base, key) {
  const status = async (path) => (await page.request.get(base + path)).status()
  const customer = page.locator('.account-form')
  await customer.locator('[name=name]').fill('Test customer')
  await customer.locator('[name=email]').fill(randomUUID() + '@example.org')
  await customer.locator('[name=password]').fill(randomUUID())
  await customer.locator('button[type=submit]').click()
  await page.locator('.account-history').waitFor()
  assert.equal(await status('/api/admin'), 401)
  await page.goto(base)
  await page.getByRole('button', { name: 'My account', exact: true }).click()
  const menu = page.locator('.account-menu')
  assert.equal(await menu.getByRole('link', { name: 'My orders' }).getAttribute('href'), '/account')
  await menu.getByRole('link', { name: 'Admin sign in' }).click()
  const admin = page.locator('.ops-login form')
  const login = async () => {
    await admin.locator('[name=adminKey]').fill(key)
    await admin.locator('button[type=submit]').click()
    await page.locator('.ops-shell').waitFor()
  }
  await login()
  await page.locator('.ops-top button').click()
  await admin.waitFor()
  assert.equal(await status('/api/admin'), 401)
  assert.equal(await status('/api/customer/orders'), 200)
  await login()
  await page.goto(base + '/account')
  await page.getByRole('button', { name: 'Sign out', exact: true }).click()
  await customer.waitFor()
  assert.equal(await status('/api/customer/orders'), 401)
  assert.equal(await status('/api/admin'), 200)
}

const ordersDir = await mkdtemp(join(tmpdir(), 'untead-logins-'))
const key = randomBytes(32).toString('base64url')
let server, browser
try {
  server = await createOrderServer({ ordersDir, ownerHash: createHash('sha256').update(key).digest('hex') })
  await listen(server)
  const base = 'http://127.0.0.1:' + server.address().port
  browser = await chromium.launch({ channel: 'chrome' })
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      viewport: { width: mobile ? 320 : 1440, height: mobile ? 720 : 900 },
      isMobile: mobile,
      hasTouch: mobile,
    })
    page.setDefaultTimeout(10000)
    await page.route('**/*', (route) =>
      new URL(route.request().url()).origin === base ? route.continue() : route.abort(),
    )
    await checkEntrances(page, base, mobile)
    if (!mobile) await checkSessions(page, base, key)
    await page.close()
  }
  console.log('Customer and admin entrances, bilingual mobile navigation and independent sessions passed.')
} finally {
  await browser?.close()
  if (server) await new Promise((resolve) => server.close(resolve))
  await rm(ordersDir, { recursive: true, force: true })
}
