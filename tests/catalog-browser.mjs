import { listen } from './listen.mjs'
// End-to-end acceptance in a disposable store. No real account keys or customer records.
import { randomBytes, createHash } from 'node:crypto'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createOrderServer } from '../server.mjs'

const tmp = await mkdtemp(join(tmpdir(), 'untead-catalog-'))
const key = randomBytes(32).toString('base64url')
const ordersDir = join(tmp, 'orders')
const server = await createOrderServer({
  ordersDir,
  ownerHash: createHash('sha256').update(key).digest('hex'),
})
await listen(server)
const base = 'http://127.0.0.1:' + server.address().port
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const adm = await browser.newPage({ viewport: { width: 1440, height: 920 } })
  const page = await browser.newPage({ viewport: { width: 1366, height: 864 } })
  const errors = []
  for (const p of [adm, page]) {
    p.setDefaultTimeout(8000)
    p.on('pageerror', (e) => errors.push(e.message))
  }
  const button = (page, name) => page.getByRole('button', { name, exact: true }).first()
  const shot = async (page, name) => {
    if (process.env.STUDIO_REVIEW) {
      await mkdir('tmp/review3', { recursive: true })
      await page.screenshot({ path: 'tmp/review3/' + name + '.jpg', quality: 88 })
    }
  }
  const save = async (name) => {
    const result = adm.waitForResponse((r) => r.url() === base + '/api/admin/save')
    await button(adm, name).click()
    assert.equal((await result).status(), 200)
    await adm.getByText('已保存修改', { exact: true }).first().waitFor()
  }
  await page.goto(base)
  await button(page, 'Quick estimate').click()
  const quick = page.locator('.quick-quote')
  const total = quick.locator('.quote-total b')
  assert.equal(await total.innerText(), 'Quote on request')
  await quick.locator('select').first().selectOption('peach')
  await button(quick, '400 gsm').click()
  await button(quick, '50k').click()
  assert.equal(await quick.locator('.price-unit').innerText(), '50K strip (3 capsules/strip)')
  await shot(page, 'quote')
  await adm.goto(base + '/admin')
  await adm.locator('[type=password]').waitFor()
  await shot(adm, 'login')
  await adm.locator('[type=password]').fill(key)
  await button(adm, '登录工作台').click()
  await adm.getByText('阶梯售价', { exact: true }).waitFor()
  await adm.getByLabel('纸张克重').selectOption('400')
  await adm.getByLabel('茶口味').selectOption('peach')
  await adm.getByLabel('第1档澳元单价').fill('1.33')
  await button(adm, '添加档位').click()
  await adm.getByLabel('第2档起订量').fill('50000')
  await adm.getByLabel('第2档澳元单价').fill('1.07')
  await save('保存售价')
  await shot(adm, 'sku')
  await button(adm, '库存与成本').click()
  await adm.getByLabel('蜜桃乌龙 · 白色库存').fill('87')
  await adm.getByLabel('蜜桃乌龙成本').fill('0.67')
  await save('保存库存与成本')
  await adm.reload()
  await button(adm, '库存与成本').click()
  assert.equal(await adm.getByLabel('蜜桃乌龙 · 白色库存').inputValue(), '87')
  await shot(adm, 'inventory')
  await adm.setViewportSize({ width: 390, height: 844 })
  await shot(adm, 'inventory-mobile')
  const data = await (await fetch(base + '/api/catalog')).json()
  assert.deepEqual(data, {
    prices: {
      'tent.400.peach.white': [
        [1000, 133],
        [50000, 107],
      ],
    },
    availability: { 'peach.white': 'available' },
  })
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await total.getByText('A$53,500.00', { exact: true }).waitFor()
  await quick.locator('select').nth(1).selectOption('teal')
  assert.equal(await total.innerText(), 'Quote on request')
  await quick.locator('select').nth(1).selectOption('white')
  await button(quick, 'Choose a template').click()
  await button(page, 'Product').click()
  assert.equal(await page.locator('.tool-panel select').first().inputValue(), 'peach')
  assert.equal(await page.locator('.estimate b').innerText(), 'A$53,500.00')
  await shot(page, 'studio')
  await button(page, 'Preview').click()
  await button(page, 'Request a quote').click()
  await page.locator('input[name=name]').fill('Studio QA')
  await page.locator('input[name=email]').fill('local@example.org')
  await page.locator('input[name=postcode]').fill('3000')
  await button(page, 'Save quote request').click()
  const id = await page.locator('.checkout-success strong').innerText()
  const { design } = JSON.parse(await readFile(join(ordersDir, id, 'order.json'), 'utf8'))
  assert.equal(design.sku, 'tent.400.peach.white')
  assert.equal(design.indicativeAUD.totalCents, 5350000)
  assert.deepEqual(design.inventory, { key: 'peach.white', strips: 50000, status: 'short' })
  assert.equal((await (await adm.request.get(base + '/api/admin')).json()).stock['peach.white'], 87)
  assert.equal((await fetch(base + '/api/admin')).status, 401)
  assert.deepEqual(errors, [])
  console.log('Owner edits, public refresh, SKU isolation, quote snapshot, stock and privacy passed.')
} finally {
  await browser.close()
  server.close()
  await once(server, 'close')
  await rm(tmp, { recursive: true, force: true })
}
