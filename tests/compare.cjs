// Change a single handoff in each isolated Chrome context. Production files stay untouched.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const changes = [
  ['quantity', 'openQuote(id, quantity)', 'openQuote(id, 2000)'],
  [
    'paper',
    'start(product, undefined, tab, quantity, paper, options)',
    'start(product, undefined, tab, quantity, 300, options)',
  ],
]
const controls = {
  name: 'compare-isolated-handoffs',
  enforce: 'pre',
  transform(code, id) {
    if (!id.endsWith('/src/Catalogue.jsx')) return
    for (const [key, original, variant] of changes) {
      assert.equal(code.split(original).length, 2, 'Review comparison marker ' + original)
      code = code.replace(original, `(globalThis.__omit === '${key}' ? ${variant} : ${original})`)
    }
    return code
  },
}

async function compare(page, url, omit) {
  await page.addInitScript((key) => {
    globalThis.__omit = key
  }, omit)
  await page.goto(url)
  const { products, productIds, price } = await import('../src/data.js')
  const section = page.locator('#packaging')
  const card = (id) => section.locator('.product-' + id)
  const quote = page.locator('dialog[open] .quick-quote')
  const quantity = quote.locator('.quote-form input[type=number]')
  const total = quote.locator('.quote-total b')
  const button = (scope, name) => scope.getByRole('button', { name, exact: true })
  const selection = '.format-grid [aria-pressed=true]'
  const result = { format: 0, rate: 0, quantity: 0, paper: 0, restoredPaper: 0 }
  await button(section.locator('.compare-qty'), '5,000').click()
  assert.equal(await section.locator('.product:visible').count(), 6)
  for (const product of productIds) {
    const item = card(product)
    const rate = await item.locator('.product-rate b').innerText()
    if (rate === price({ product, quantity: 5000 }).unit) result.rate++
    await item.click()
    if ((await quote.locator('h2').innerText()) === products[product].title[0]) result.format++
    if ((await quantity.inputValue()) === '5000') result.quantity++
    assert.equal(
      await total.innerText(),
      price({ product, quantity: Number(await quantity.inputValue()) }).total,
    )
    await page.keyboard.press('Escape')
    await quote.waitFor({ state: 'hidden' })
  }

  for (const [product, action, tool, width] of [
    ['fold', 'Choose a template', 'Templates', 1366],
    ['gift', 'Upload artwork', 'Uploads', 390],
  ]) {
    await page.setViewportSize({ width, height: 844 })
    await card(product).click()
    await button(quote, '400 gsm').click()
    await quantity.fill('999')
    assert.equal(await quote.locator('.quote-actions button:disabled').count(), 2)
    await quantity.fill('2999')
    const expected = price({ product, quantity: 2999, paper: 400 }).total
    assert.equal(await total.innerText(), expected)
    await button(quote, action).click()
    assert.equal(await page.locator('.tools [aria-pressed=true]').getAttribute('aria-label'), tool)
    for (const key of ['paper', 'restoredPaper']) {
      if (key === 'restoredPaper') await page.reload()
      await button(page.locator('.tools'), 'Product').click()
      assert.equal(await page.locator(selection).innerText(), products[product].title[0])
      assert.equal(await page.locator('.tool-panel input[type=number]').inputValue(), '2999')
      assert.equal(await page.locator('.estimate b').innerText(), expected)
      if ((await button(page, '400 gsm').getAttribute('aria-pressed')) === 'true') result[key]++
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
    const full = { format: 6, rate: 6, quantity: 6, paper: 2, restoredPaper: 2 }
    assert.deepEqual(results.full, full)
    assert.deepEqual(results.quantity, { ...full, quantity: 0 })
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
