const { listen } = require('./listen.mjs')
// Run after the frontend build. All file chooser and canvas checks stay local.
const assert = require('node:assert/strict')
const { chromium } = require('playwright')

async function exercise(page, url) {
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  const click = (name) => button(name).click()
  const canvas = page.locator('.surface canvas')
  const pixel = (x, y, target = canvas) =>
    target.evaluate(
      (el, [x, y]) =>
        [...el.getContext('2d').getImageData((el.width * x) / 120, (el.height * y) / 85, 1, 1).data].slice(
          0,
          3,
        ),
      [x, y],
    )
  const hex = async (label, value) => {
    const input = page.getByLabel(label + ' HEX', { exact: true })
    await input.fill(value)
    await input.press('Enter')
  }
  const fit = async () => {
    const overflow = await page
      .locator('.tool-panel, .studio-header, .editor')
      .evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.className))
    assert.deepEqual(overflow, [])
  }
  const shot = (name) => process.env.ART_SCREENSHOTS && page.screenshot({ path: 'tmp/art-' + name + '.png' })
  await page.goto(url)
  await click('Start designing')
  await click('Templates')
  await click('Edit background')
  await hex('Paper colour', 'fed')
  await hex('Illustration colour', '#00aabc')
  await click('Remove illustration')
  const paper = [255, 238, 221]
  assert.deepEqual(await pixel(7, 7), paper)
  await click('Apply to all sides')
  await click('Back')
  assert.deepEqual(await pixel(7, 7), paper)
  assert.equal(await page.locator('.tool-panel select').inputValue(), 'none')
  await click('Undo')
  assert.notDeepEqual(await pixel(7, 7), paper)
  await click('Redo')
  assert.deepEqual(await pixel(7, 7), paper)
  await click('Front')
  await click('Text')
  assert.equal(await page.locator('textarea').inputValue(), 'LINDQUAY HOUSE')
  await page.locator('.surface').click({ position: { x: 30, y: 30 } })
  await page.getByLabel('Paper colour HEX').waitFor()
  await shot('bg')
  await click('Graphics')
  const symbol = (name) => page.locator('.symbol-grid').getByRole('button', { name, exact: true }).click()
  await symbol('circle')
  await hex('Fill', '#123456')
  await click('Outline')
  await hex('Outline', '#990000')
  assert.deepEqual(await pixel(60, 17.5), [18, 52, 86])
  assert.deepEqual(await pixel(65.7, 17.5), [153, 0, 0])
  await shot('circle')
  await click('No outline')
  assert.deepEqual(await pixel(65.8, 17.5), paper)
  await click('Undo')
  assert.deepEqual(await pixel(65.7, 17.5), [153, 0, 0])
  await click('Fill')
  await click('No fill')
  assert.deepEqual(await pixel(60, 17.5), paper)
  await click('Undo')
  assert.deepEqual(await pixel(60, 17.5), [18, 52, 86])
  await click('Save design')
  await page.getByText('Saved to My designs').waitFor()
  await page.reload()
  await canvas.waitFor()
  assert.deepEqual(await pixel(60, 17.5), [18, 52, 86])
  await click('Preview')
  const proof = page.locator('dialog[open] canvas')
  assert.deepEqual(await pixel(60, 17.5, proof), [18, 52, 86])
  await page.keyboard.press('Escape')
  await click('Graphics')
  for (const shape of ['star', 'flower', 'box']) {
    await symbol(shape)
    await hex('Fill', '#2b85f6')
    assert.deepEqual(await pixel(60, shape === 'flower' ? 14.5 : 16), [43, 133, 246], shape)
    await click('Delete layer')
  }
  await symbol('line')
  await hex('Line colour', '#445566')
  assert.deepEqual(await pixel(60, 17.5), [68, 85, 102])
  await click('Back to home')

  await page.setViewportSize({ width: 390, height: 844 })
  await click('Upload artwork')
  await fit()
  await shot('upload')
  const choose = async (files) => {
    const pending = page.waitForEvent('filechooser')
    await click('Choose files')
    const chooser = await pending
    await chooser.setFiles(files)
  }
  await choose('public/images/logo.png')
  await page.locator('.layer-outline').waitFor()
  const box = await page.locator('.layer-outline').boundingBox()
  const card = await canvas.boundingBox()
  assert.ok(box.y + box.height < card.y + (card.height * 35) / 85, 'Logo must be above the capsule strip')
  await shot('logo')
  await click('Use as background')
  assert.ok((await page.locator('.layer-outline').boundingBox()).height >= card.height - 1)
  await click('Undo')
  await choose('public/images/logo.png')
  await page.getByRole('alert').waitFor()
  await choose(['public/images/347.jpg', 'public/images/509.jpg'])
  await page.locator('.upload-row').nth(2).waitFor()
  assert.equal(await page.getByRole('alert').count(), 0)
  await click('Layers')
  assert.equal(await page.locator('.layers button').count(), 3)
  await click('Edit background')
  await fit()
  await click('Graphics')
  await symbol('circle')
  await fit()
  await shot('mobile-fill')
  for (const [width, height] of [
    [320, 720],
    [844, 390],
    [1024, 768],
    [1366, 768],
  ]) {
    await page.setViewportSize({ width, height })
    await fit()
  }

  await click('Back to home')
  await click('Upload artwork')
  await click('Product')
  await page.locator('.format-grid .product-fold').click()
  await click('Background')
  await hex('Paper colour', '#236a88')
  await click('Apply to all sides')
  for (const label of ['Cover', 'Inside left', 'Inside right', 'Back']) {
    await click(label)
    assert.deepEqual(await pixel(7, 7), [35, 106, 136])
  }
  await click('Preview')
  await page.locator('dialog[open] canvas').waitFor()
  await page.keyboard.press('Escape')
  await click('Product')
  await page.locator('.format-grid .product-tent').click()
  await button('Cancel').waitFor()
  await click('Cancel')
  await click('Background')
  await hex('Paper colour', '#fffdf7')
  await click('Apply to all sides')
  await click('Preview')
  await page.getByText('Add artwork or choose a template first.').waitFor()
  assert.equal(await page.locator('dialog[open]').count(), 0)
}

async function run() {
  const { createOrderServer } = await import('../server.mjs')
  const server = await createOrderServer({ ordersDir: 'tmp/art-orders', distDir: process.env.ART_TEST_DIST })
  await listen(server)
  let browser
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true })
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    page.setDefaultTimeout(6000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await exercise(page, 'http://127.0.0.1:' + server.address().port)
    assert.deepEqual(errors, [])
    console.log('Background, shape paint, saved proof, file chooser and responsive layout passed')
  } finally {
    await browser?.close()
    server.close()
  }
}
run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
