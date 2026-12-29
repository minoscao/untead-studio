// Run from the project root: node tests/landing.cjs [path/to/v1/dist]
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const archive = process.argv[2]
const directory = 'tmp/landing'
fs.mkdirSync(directory, { recursive: true })

async function serve() {
  const { createServer, preview } = await import('vite')
  const server = { host: '127.0.0.1', port: 25673, open: false }
  if (archive) return preview({ preview: server, build: { outDir: path.resolve(archive) } })
  // These switches only exist in the transformed test bundle. No disk edits or production flags.
  const experiment = {
    name: 'price-handoff-ablation',
    enforce: 'pre',
    transform(code, id) {
      if (!id.endsWith('/src/main.jsx')) return
      const call = "start(choice, undefined, 'product', n, variant.paper, variant)"
      assert.ok(code.includes(call), 'Price action changed, review the experiment')
      const templateCall = "start(d.product, i, 'text')"
      assert.ok(code.includes(templateCall), 'Template action changed, review the experiment')
      return code
        .replace(templateCall, "start(d.product, location.search === '?template' ? undefined : i, 'text')")
        .replace(
          call,
          `start(
        location.search === '?family' ? ({hang:'hang',tent:'tent',gift:'gift',flat:'hang',fold:'hang',door:'tent'})[choice] : choice,
        undefined, 'product', location.search === '?quantity' ? undefined : n, variant.paper, variant
      )`,
        )
    },
  }
  const vite = await createServer({
    cacheDir: 'node_modules/.vite-landing',
    server: { ...server, hmr: false, watch: null },
    plugins: [experiment],
  })
  return vite.listen()
}

async function run(page, url) {
  const { products, productIds, templates } = await import('../src/data.js')
  if (!archive) {
    const prices = Object.fromEntries(
      productIds.map((id) => [
        id + '.300.jasmine.white',
        [
          [1000, 120],
          [5000, 101],
        ],
      ]),
    )
    await page.route('**/api/catalog', (route) => route.fulfill({ json: { prices, availability: {} } }))
  }
  const results = {}
  const first = page.locator('.hero-actions .btn').first()
  const home = async (variant) => {
    await page.goto(url + variant)
    await first.waitFor()
    await page.evaluate(() => document.fonts.ready)
  }
  const runName = archive ? 'v1' : 'current'
  const leaveStudio = async () => {
    await page.goBack()
    await first.waitFor()
  }
  for (const variant of archive ? [''] : ['', '?family', '?quantity']) {
    const counts = { format: 0, quantity: 0, estimate: 0 }
    await home(variant)
    for (const product of Object.values(products)) {
      const tabs = page.locator('#pricing .tabs button')
      const label = product.title[0]
      if (archive)
        await tabs
          .nth(
            product.title[0] === 'Gift box'
              ? 2
              : ['Tent card', 'Door hanger'].includes(product.title[0])
                ? 1
                : 0,
          )
          .click()
      else await page.getByRole('button', { name: label, exact: true }).and(tabs).click()
      const row = page.locator('#pricing tbody tr').filter({ hasText: /^5,000/ })
      const total = await row.locator('td').nth(2).innerText()
      await row.locator('button').click()
      if ((await page.locator('.format-grid [aria-pressed=true]').innerText()) === label) counts.format++
      if ((await page.locator('.tool-panel input[type=number]').inputValue()) === '5000') counts.quantity++
      if ((await page.locator('.estimate b').innerText()) === total) counts.estimate++
      await leaveStudio()
    }
    results[variant || runName] = counts
  }
  for (const variant of archive ? [''] : ['', '?template']) {
    let correct = 0
    await home(variant)
    for (const [index, template] of templates.entries()) {
      if (index >= 4) await page.locator('#templates .more').click()
      await page.locator('.gallery button').nth(index).click()
      if ((await page.locator('.tool-panel textarea').inputValue()) === template.title) correct++
      await leaveStudio()
    }
    results['templates' + variant] = correct
  }
  await home('')
  await page.locator('#pricing tbody tr').first().locator('button').click()
  assert.equal(await page.locator('.tool-panel input[type=number]').inputValue(), '1000')
  assert.equal(await page.locator('.tool-panel select').first().inputValue(), 'jasmine')
  await leaveStudio()
  // Reach the same blank upload workspace, with and without the direct shortcut.
  let blank
  for (const direct of [true, false]) {
    await home('')
    if (!direct) await page.addStyleTag({ content: '.hero-actions .outline { display: none }' })
    await page.evaluate(() => {
      window.presses = 0
      document.addEventListener('click', () => window.presses++, true)
    })
    if (await page.locator('.hero-actions .outline').isVisible())
      await page.locator('.hero-actions .outline').click()
    else {
      await first.click()
      for (const name of ['Templates', 'Start with a blank', 'Uploads']) {
        await page.getByRole('button', { name, exact: true }).click()
      }
    }
    await page.locator('.drop').waitFor()
    const canvas = page.locator('.surface canvas')
    if (direct) blank = await canvas.evaluate((el) => el.toDataURL())
    else
      assert.ok(
        await canvas.evaluate((el, pixels) => el.toDataURL() === pixels, blank),
        'Blank designs differ',
      )
    results[direct ? 'uploadClicks' : 'noShortcutClicks'] = await page.evaluate(() => window.presses)
    await leaveStudio()
  }
  for (const summary of await page.locator('#faq summary').all()) {
    await summary.press('Enter')
    await page.locator('#faq details[open] p').waitFor()
    await summary.press('Enter')
  }
  assert.equal(await page.locator('#faq details[open]').count(), 0)
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await home('')
    if (width < 900) {
      await page.locator('.hamburger').press('Enter')
      const before = await page.evaluate(() => !!document.activeElement.closest('.site-head nav'))
      await page.keyboard.press('Tab')
      const after = await page.evaluate(() => !!document.activeElement.closest('.site-head nav'))
      results['keyboard' + width] = before || after
      await page.keyboard.press('Escape')
    }
    const process = page.locator('#how')
    const pricing = page.locator('#pricing')
    results['process' + width] = await process.locator('p:visible').count()
    const actions = pricing.locator('tbody button')
    const labels = await actions.evaluateAll((els) =>
      els.map((el) => el.getAttribute('aria-label') || el.innerText.trim()),
    )
    results['priceNames' + width] = new Set(labels.filter(Boolean)).size
    for (const [id, block] of [
      ['how', process],
      ['price', pricing],
    ]) {
      await block.screenshot({ path: directory + '/' + runName + '-' + id + '-' + width + '.png' })
    }
    let overflow = 0
    for (const tab of await pricing.locator('.tabs button').all()) {
      await tab.click()
      overflow = Math.max(
        overflow,
        await pricing.locator('.table-scroll').evaluate((el) => el.scrollWidth - el.clientWidth),
      )
    }
    results['overflow' + width] = overflow
    if (!archive) {
      assert.equal(results['process' + width], 4)
      assert.equal(results['priceNames' + width], 5)
      assert.equal(results['overflow' + width], 0)
      if (width < 900) assert.ok(results['keyboard' + width])
    }
  }
  console.table(results)
  fs.writeFileSync(directory + '/' + runName + '.json', JSON.stringify(results, null, 2))
  if (!archive) {
    const n = productIds.length
    assert.deepEqual(results.current, { format: n, quantity: n, estimate: n })
    assert.deepEqual(results['?family'], { format: 3, quantity: n, estimate: n })
    assert.deepEqual(results['?quantity'], { format: n, quantity: 0, estimate: 0 })
    assert.equal(results.templates, 8)
    assert.equal(results['templates?template'], 4)
    assert.equal(results.uploadClicks, 1)
    assert.equal(results.noShortcutClicks, 4)
  }
}

;(async () => {
  const server = await serve()
  let browser
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true })
    const page = await browser.newPage({ reducedMotion: 'reduce' })
    page.setDefaultTimeout(8000)
    await run(page, 'http://127.0.0.1:' + server.httpServer.address().port + '/')
  } finally {
    await browser?.close()
    await server.close()
  }
})().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
