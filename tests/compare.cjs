// Change a single handoff in each isolated Chrome context. Production files stay untouched.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const handoff = 'start(product, undefined, tab, quantity, paper, options)'
const controls = {
  name: 'compare-isolated-handoffs',
  enforce: 'pre',
  transform(code, id) {
    if (!id.endsWith('/src/Catalogue.jsx')) return
    assert.equal(code.split(handoff).length, 2, 'Review comparison marker ' + handoff)
    return code.replace(
      handoff,
      "start(product, undefined, tab, globalThis.__omit === 'quantity' ? 2000 : quantity, globalThis.__omit === 'paper' ? 300 : paper, options)",
    )
  },
}

async function compare(page, url, omit) {
  await page.addInitScript((key) => {
    globalThis.__omit = key
  }, omit)
  const { products, productIds, makeDesign } = await import('../src/data.js')
  // The first configured tier is above every default count.
  const prices = Object.fromEntries(
    productIds.flatMap((id) => [
      [id + '.300.jasmine.white', [[5000, 125]]],
      [id + '.400.jasmine.white', [[1000, 150]]],
    ]),
  )
  await page.route('**/api/catalog', (route) => route.fulfill({ json: { prices } }))
  await page.route('**/api/customer/session', (route) => route.fulfill({ json: { user: null } }))
  await page.goto(url)
  const section = page.locator('#packaging')
  const card = (id) => section.locator('.product-' + id)
  const quote = page.locator('dialog[open] .quick-quote')
  const quantity = quote.locator('.quote-form input[type=number]')
  const total = quote.locator('.quote-total b')
  const button = (scope, name) => scope.getByRole('button', { name, exact: true })
  const selection = '.format-grid [aria-pressed=true]'
  const result = { format: 0, rate: 0, quantity: 0, paper: 0, restoredQuantity: 0, restoredPaper: 0 }
  const close = async () => {
    await page.keyboard.press('Escape')
    await quote.waitFor({ state: 'hidden' })
  }
  await section.waitFor()
  assert.equal(await section.locator('.compare-qty').count(), 0)
  assert.equal(await section.locator('.product:visible').count(), 6)
  for (const product of productIds) {
    const item = card(product)
    const rate = item.locator('.product-rate b')
    assert.equal(await rate.innerText(), 'Quote on request')
    await item.click()
    if ((await quote.locator('h2').innerText()) === products[product].title[0]) result.format++
    assert.equal(await quantity.inputValue(), String(makeDesign(product).quantity))
    await button(quote.locator('.qty-row'), '5k').click()
    assert.equal(await quantity.inputValue(), '5000')
    assert.equal(await total.innerText(), 'A$6,250.00')
    await close()
    if ((await rate.innerText()) === 'A$1.25') result.rate++
    const unit = product === 'gift' ? 'boxes' : 'strips'
    assert.ok((await item.innerText()).includes('5,000 ' + unit))
  }

  for (const [product, action, tool, width] of [
    ['fold', 'Choose a template', 'Templates', 1366],
    ['gift', 'Upload artwork', 'Uploads', 390],
  ]) {
    await page.setViewportSize({ width, height: 844 })
    await card(product).click()
    await quote.waitFor()
    const formats = quote.locator('.quote-formats')
    const other = product === 'gift' ? 'fold' : 'gift'
    await button(quote, '400 gsm').click()
    await quantity.fill('2999')
    await button(formats, products[other].title[0]).click()
    assert.equal(await button(quote, '300 gsm').getAttribute('aria-pressed'), 'true')
    assert.notEqual(await quantity.inputValue(), '2999')
    await button(formats, products[product].title[0]).click()
    assert.equal(await quantity.inputValue(), '2999')
    await quantity.fill('999')
    assert.equal(await quote.locator('.quote-actions button:disabled').count(), 2)
    await close()
    await card(product).click()
    assert.equal(await quantity.inputValue(), '2999', 'Keep the last valid count')
    const expected = 'A$4,498.50'
    assert.equal(await total.innerText(), expected)
    await button(quote, action).click()
    assert.equal(await page.locator('.tools [aria-pressed=true]').getAttribute('aria-label'), tool)
    for (const restored of [false, true]) {
      if (restored) {
        await page.goBack()
        await card(product).click()
        assert.equal(await quantity.inputValue(), '2999')
        assert.equal(await button(quote, '400 gsm').getAttribute('aria-pressed'), 'true')
        await close()
        await page.goForward()
        await page.reload()
      }
      await button(page.locator('.tools'), 'Product').click()
      assert.equal(await page.locator(selection).innerText(), products[product].title[0])
      if ((await page.locator('.tool-panel input[type=number]').inputValue()) === '2999')
        result[restored ? 'restoredQuantity' : 'quantity']++
      if ((await button(page, '400 gsm').getAttribute('aria-pressed')) === 'true')
        result[restored ? 'restoredPaper' : 'paper']++
      const estimate = omit === 'paper' ? 'Quote on request' : omit === 'quantity' ? 'A$3,000.00' : expected
      await page.locator('.estimate').getByText(estimate, { exact: true }).waitFor({ state: 'attached' })
    }
    await page.goBack()
  }
  return result
}

async function run() {
  const { createServer } = await import('vite')
  const vite = await createServer({
    cacheDir: 'node_modules/.vite-compare',
    server: { host: '127.0.0.1', port: 25673, hmr: false, watch: null },
    plugins: [controls],
  })
  let browser
  try {
    await vite.listen()
    browser = await chromium.launch({ channel: 'chrome' })
    const results = {}
    for (const key of ['full', 'quantity', 'paper']) {
      const page = await browser.newPage({ reducedMotion: 'reduce' })
      page.setDefaultTimeout(8000)
      results[key] = await compare(page, vite.resolvedUrls.local[0], key)
      await page.close()
    }
    console.table(results)
    const full = { format: 6, rate: 6, quantity: 2, paper: 2, restoredQuantity: 2, restoredPaper: 2 }
    assert.deepEqual(results.full, full)
    assert.deepEqual(results.quantity, { ...full, quantity: 0, restoredQuantity: 0 })
    assert.deepEqual(results.paper, { ...full, paper: 0, restoredPaper: 0 })
  } finally {
    await browser?.close()
    await vite.close()
  }
}
run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
