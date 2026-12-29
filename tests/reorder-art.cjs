// Local-only round trip through the order serializer, private file blobs, editor and printable proof.
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { createServer } = require('node:http')
const { chromium } = require('playwright')
const { listen } = require('./listen.mjs')
const { makeDesign, typeLayer } = require('../src/data.js')
const { orderPayload } = require('../src/order.js')
const { parseOrder } = require('../server/order.mjs')

async function roundTrip(browser, page) {
  const source = await browser.newPage()
  await source.setContent(
    '<style>@page{size:120mm 85mm;margin:0}body{margin:0}div{height:80mm;break-after:page;background:#c02323}div+div{background:#2244ce;break-after:auto}</style><div></div><div></div>',
  )
  const pdf = await source.pdf({ preferCSSPageSize: true, printBackground: true })
  await source.close()
  const logo = 'data:image/png;base64,' + readFileSync('public/images/logo.png').toString('base64')
  const d = makeDesign('fold', 0, true)
  Object.assign(d, { paper: 400, quantity: 9350, colour: 'teal', flavour: 'peach' })
  d.files = [
    { name: '卡纸.pdf', data: 'data:application/pdf;base64,' + pdf.toString('base64'), pages: 2, page: 2 },
    { name: 'logo.png', data: logo, pages: 1, page: 1 },
    { name: 'unused.png', data: logo, pages: 1, page: 1 },
  ]
  const layer = { type: 'image', file: '卡纸.pdf', x: 60, y: 42.5, size: 120, angle: 0 }
  d.faces[0].layers.push({ ...layer, page: 1 })
  d.faces[1].layers.push({ ...layer, page: 2 })
  d.faces[2].layers.push({
    type: 'shape',
    shape: 'circle',
    x: 48,
    y: 10,
    size: 9,
    angle: 0,
    ink: null,
    fill: '#123456',
  })
  d.faces[3].layers.push(
    { ...layer, file: 'logo.png', page: 1, y: 20, size: 32 },
    { ...typeLayer('Summer 茶', 54, 65, 5, '#781114', 'Modern'), bold: true, spacing: 2, angle: -8 },
  )
  Object.assign(d.faces[3], { bg: '#ffd7bf', customBackground: true })
  const input = orderPayload(d, { name: 'Local test', email: 'local@example.org', postcode: '3000' }, logo)
  const { order, attachments } = parseOrder(input)
  const data = Object.fromEntries(
    order.files.map(({ storedAs }) => [storedAs, attachments[storedAs].toString('base64')]),
  )
  const result = await page.evaluate(
    async ({ order, data }) => {
      const { restoreDesign } = await import('/src/reorder.js')
      const { proof, paint } = await import('/src/Artwork.jsx')
      const { orderPayload } = await import('/src/order.js')
      const { makeDesign, productIds, templates } = await import('/src/data.js')
      const calls = []
      const getFile = async (name) => {
        calls.push(name)
        return new Blob([Uint8Array.fromBase64(data[name])])
      }
      // Stored UI URLs must not influence downloads or the renderer.
      order.design.files[0].src = 'https://example.invalid/missing'
      const before = JSON.stringify(order)
      const copy = await restoreDesign(order, getFile)
      const preview = await proof(copy, (en) => en)
      const pixel = (i, x, y) => {
        const canvas = document.createElement('canvas')
        paint(canvas, copy, i, 4)
        return [...canvas.getContext('2d').getImageData(x * 4, y * 4, 1, 1).data].slice(0, 3)
      }
      const next = orderPayload(copy, {}, preview, { prices: { 'fold.400.peach.teal': [[1000, 120]] } })
      const full = {
        calls: [...calls],
        id: copy.id,
        source: next.reorderOf,
        proof: preview.startsWith('data:image/png;base64,'),
        colours: [pixel(0, 60, 40), pixel(1, 60, 40), pixel(2, 48, 10), pixel(3, 8, 8)],
        options: [copy.product, copy.paper, copy.flavour, copy.colour, copy.quantity],
        originalPages: next.design.faces.slice(0, 2).map((f) => f.layers[0].page),
        currentPage: next.design.files[0].page,
        preserved: next.files.every((file, i) => file.data.split(',')[1] === data[order.files[i].storedAs]),
        text: copy.faces[3].layers[1].text,
        amount: next.expectedTotal,
        stripped: !(
          'contact' in copy ||
          'indicativeAUD' in copy ||
          'inventory' in copy ||
          'requestId' in copy
        ),
      }
      copy.faces[3].layers[1].text = 'Revised'
      full.unchanged = before === JSON.stringify(order)
      for (const product of productIds) {
        for (const index of templates.keys()) {
          const design = makeDesign(product, index)
          const simple = await restoreDesign({ id: order.id, design, files: [] }, getFile)
          const title = simple.faces[0].layers[0]
          if (
            simple.template !== index ||
            simple.id === design.id ||
            title.id === design.faces[0].layers[0].id ||
            title.text !== design.faces[0].layers[0].text
          ) {
            throw new Error('Template copy failed: ' + product + ' / ' + index)
          }
        }
      }
      const failures = []
      for (const mode of ['missing', 'unsafe', 'badPage', 'wrongSize', 'invalidColour']) {
        const bad = structuredClone(order)
        if (mode === 'missing') bad.files.pop()
        if (mode === 'unsafe') bad.files[0].storedAs = '../other'
        if (mode === 'badPage') bad.design.faces[0].layers[0].page = 3
        if (mode === 'wrongSize') bad.files[0].size++
        if (mode === 'invalidColour') bad.design.faces[0].bg = 'url(https://example.invalid/missing)'
        try {
          await restoreDesign(bad, getFile)
        } catch {
          failures.push(mode)
        }
      }
      return { ...full, failures, unsafeDownload: calls.includes('../other') }
    },
    { order, data },
  )
  const [red, blue, fill, paper] = result.colours
  assert.ok(red[0] > 150 && red[2] < 90 && blue[0] < 90 && blue[2] > 150)
  assert.deepEqual(fill, [18, 52, 86])
  assert.deepEqual(paper, [255, 215, 191])
  assert.notEqual(result.id, d.id)
  assert.equal(result.source, order.id)
  assert.deepEqual(result.calls, ['artwork-1.pdf', 'artwork-2.png'])
  assert.deepEqual(result.options, ['fold', 400, 'peach', 'teal', 9350])
  assert.deepEqual(result.originalPages, [1, 2])
  assert.equal(result.currentPage, 2)
  assert.equal(result.text, 'Summer 茶')
  assert.equal(result.amount, 9350 * 120)
  for (const key of ['proof', 'preserved', 'stripped', 'unchanged']) assert.equal(result[key], true, key)
  assert.deepEqual(result.failures, ['missing', 'unsafe', 'badPage', 'wrongSize', 'invalidColour'])
  assert.equal(result.unsafeDownload, false)
}

async function run() {
  const { createServer: createViteServer } = await import('vite')
  const vite = await createViteServer({
    cacheDir: 'node_modules/.vite-reorder',
    server: { middlewareMode: true, watch: null, hmr: false },
  })
  const server = createServer(vite.middlewares)
  let browser
  try {
    await listen(server)
    browser = await chromium.launch({ channel: 'chrome', headless: true })
    const page = await browser.newPage()
    await page.goto('http://127.0.0.1:' + server.address().port)
    await roundTrip(browser, page)
    console.log(
      'Reorder artwork passed: independent copy, PNG, two PDF pages, proof, current price and missing files.',
    )
  } finally {
    await browser?.close()
    await vite.close()
    server.close()
  }
}

run().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
