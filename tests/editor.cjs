const { listen } = require('./listen.mjs')
// One removed mechanism per browser context. No experiment switches are shipped to customers.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const { resolve } = require('node:path')
const fs = require('node:fs')
const baseline = process.argv[2]
const results = {}
let browser, server
const changes = [
  ['panelOrder', 'data.js', '[0, null, null, 1]', '[0,1,null,null]', 'backPanel'],
  ['guardExit', 'Studio.jsx', 'await flush()', '(await flush(),true)', 'storageFailure'],
  ['perLayerPage', 'Artwork.jsx', 'file?.views?.[page] ?? file', 'file', 'pageIdentity'],
  [
    'isolateRender',
    'Artwork.jsx',
    '[design.faces[face], design.files, design.colour, design.product, face, res]',
    '[design, face, res]',
    'renderIsolation',
  ],
  [
    'templateColour',
    'Panels.jsx',
    '{ template: t.template, faces: t.faces }',
    '{ template:t.template, faces:t.faces, colour:templates[i??0].colour }',
    'independentChoices',
  ],
  [
    'keepLibrary',
    'Panels.jsx',
    '{ template: t.template, faces: t.faces }',
    '{ template:t.template,faces:t.faces,files:[]}',
    'independentChoices',
  ],
  ['keyedUndo', 'useDocument.js', 'key === h.key', 'h.key !== null', 'undo'],
  ['typingMerge', 'useDocument.js', 'time - h.time < 470', 'false', 'undo'],
  [
    'ignoreWhitespace',
    'Studio.jsx',
    'hasArtwork(d)',
    "d.faces.some(f => f.layers.length || f.motif!=='none')",
    'blank',
  ],
  [
    'keepTea',
    'data.js',
    '{ ...d, product, faces }',
    "{...d,product,faces,flavour:product==='gift'?'jasmine':d.flavour}",
    'switches',
  ],
  ['sideLossCheck', 'Studio.jsx', 'losesFaces(d, id)', 'false', 'switches'],
  ['slowDraft', 'useDraft.js', 'setTimeout(flush, writeDelay)', 'setTimeout(flush, 700)', 'recovery'],
  ['quoteDisclosure', 'Preview.jsx', 'quoteNote(d, l, catalog)', "''", 'smallRun,paper'],
]
async function serve() {
  if (baseline) {
    const { createOrderServer } = await import('../server.mjs')
    server = await createOrderServer({ distDir: resolve(baseline, 'dist'), ordersDir: 'tmp/review/orders' })
    await listen(server)
    return 'http://127.0.0.1:' + server.address().port
  }
  const { createServer } = await import('vite')
  const vite = await createServer({
    cacheDir: 'node_modules/.vite-editor',
    server: { host: '127.0.0.1', port: 25673, hmr: false, watch: null },
    plugins: [
      {
        name: 'isolated-editor-controls',
        enforce: 'pre',
        transform(code, id) {
          for (const [key, module, source, variant] of [...changes].reverse()) {
            if (!id.endsWith('/src/' + module)) continue
            assert.equal(code.split(source).length, 2, 'needle changed: ' + source)
            code = code.replace(
              source,
              '(globalThis.__omit === "' + key + '" ? (' + variant + ') : (' + source + '))',
            )
          }
          return code
        },
      },
    ],
  })
  await vite.listen()
  server = vite
  return vite.resolvedUrls.local[0]
}
const cases = {
  async backPanel(p, click) {
    await click('Start designing')
    await click('Back')
    await click('Text')
    await p.locator('textarea').fill('Back label')
    await click('Product')
    await p.locator('.format-grid button').nth(2).click()
    await click('Back')
    await click('Text')
    const current = () => p.locator('textarea').evaluateAll((fields) => fields.map((field) => field.value))
    const back = await current()
    await click('Inside left')
    const left = await current()
    return [Number(back.includes('Back label')), Number(!left.includes('Back label'))]
  },
  async storageFailure(p, click) {
    await click('Start designing')
    await p.evaluate(() =>
      Object.defineProperty(window, 'indexedDB', {
        get() {
          throw new Error('Storage denied')
        },
      }),
    )
    await click('Text')
    await p.locator('textarea').fill('Keep this edit')
    await click('Back to home')
    await p.waitForTimeout(300)
    const warned = await p.locator('dialog[open]').count()
    if (warned) await click('Cancel')
    const kept = await p
      .locator('textarea')
      .evaluateAll((fields) => fields.some((field) => field.value === 'Keep this edit'))
    return [Number(!!warned && kept)]
  },
  async pageIdentity(p, click) {
    const sample = await browser.newPage()
    await sample.setContent(
      '<style>@page{size:120mm 85mm;margin:0}body{margin:0}div{height:80mm;break-after:page;background:#c02323}div+div{background:#2244ce;break-after:auto}</style><div></div><div></div>',
    )
    const buffer = await sample.pdf({ preferCSSPageSize: true, printBackground: true })
    await sample.close()
    await click('Upload artwork')
    await p
      .locator('input[type=file]')
      .setInputFiles({ name: 'two.pdf', mimeType: 'application/pdf', buffer })
    const select = p.locator('.tool-panel select')
    await select.selectOption('2')
    await p.locator('.tool-panel select:enabled').waitFor()
    await click('Back')
    await p.locator('.upload-row button').first().click()
    await select.selectOption('1')
    await p.locator('.tool-panel select:enabled').waitFor()
    await click('Preview')
    const panel = p.locator('dialog[open] canvas')
    const sampleFace = async () => {
      await p.waitForTimeout(180)
      return panel.evaluate((c) => {
        const [r, , b] = c.getContext('2d').getImageData(c.width >> 1, c.height * 0.15, 1, 1).data
        return b - r
      })
    }
    await panel.waitFor()
    const front = await sampleFace()
    await p.locator('dialog[open]').getByRole('button', { name: 'Back', exact: true }).click()
    const back = await sampleFace()
    return [Number(front > 60), Number(back < -60)]
  },
  async renderIsolation(p, click) {
    await click('Start designing')
    await p.waitForTimeout(450)
    await p.evaluate(() => {
      window.resetCount = 0
      const obs = new MutationObserver((r) => (window.resetCount += r.length))
      const targets = document.querySelectorAll('.editor canvas')
      if (targets.length < 3) throw new Error('No editing canvases')
      targets.forEach((c) => obs.observe(c, { attributeFilter: ['width'] }))
    })
    await click('400 gsm')
    await p.locator('.tool-panel input[type=number]').fill('2800')
    await p.locator('.tool-panel select').selectOption('peach')
    await p.waitForTimeout(240)
    const resets = await p.evaluate(() => window.resetCount)
    console.log('Canvas width resets for three non-visual choices', resets)
    return [Number(resets === 0)]
  },
  async independentChoices(p, click) {
    await click('Start designing')
    await click('Brick red')
    await click('Uploads')
    await p.locator('input[type=file]').setInputFiles('public/images/logo.png')
    await p.locator('.upload-row').waitFor()
    await click('Templates')
    await click('Olive grove')
    await click('Text')
    assert.equal(await p.locator('textarea').inputValue(), 'Casa Olmaia')
    await click('Product')
    const colour = await p.locator('.colour-row [aria-pressed=true]').getAttribute('aria-label')
    await click('Uploads')
    return [Number(colour === 'Brick red'), await p.locator('.upload-row').count()]
  },
  async undo(p, click) {
    await click('Start designing')
    await click('Text')
    await p.clock.setFixedTime(new Date('2026-12-28T10:00:00Z'))
    await p.locator('textarea').fill('Front label')
    await click('Back')
    await p.locator('textarea').fill('Back label')
    await click('Undo')
    await click('Front')
    const first = await p.locator('textarea').inputValue()
    await p.locator('textarea').fill('A')
    await p.locator('textarea').fill('AB')
    await click('Undo')
    await click('Text')
    return [Number(first === 'Front label'), Number((await p.locator('textarea').inputValue()) === first)]
  },
  async blank(p, click) {
    await click('Upload artwork')
    await click('Text')
    await click('Add text')
    await p.locator('textarea').fill('    ')
    await click('Preview')
    await p.waitForTimeout(150)
    return [
      Number(
        (await p.locator('dialog[open]').count()) === 0 &&
          (await p.locator('[role=status],[role=alert]').count()) > 0,
      ),
    ]
  },
  async switches(p, click) {
    await click('Start designing')
    await p.locator('.tool-panel select').selectOption('peach')
    await p.locator('.format-grid button').nth(3).click()
    const kept = (await p.locator('.tool-panel select').inputValue()) === 'peach'
    await p.locator('.format-grid button').nth(2).click()
    await click('Inside right')
    await click('Text')
    await click('Add text')
    await p.locator('textarea').fill('Must retain this')
    await click('Product')
    await p.locator('.format-grid button').first().click()
    const warned = (await p.locator('dialog[open]').count()) > 0
    if (warned) await click('Cancel')
    const sides = await p.locator('.sides button').count()
    return [Number(kept), Number(warned && sides === 4)]
  },
  async recovery(p, click) {
    await click('Start designing')
    const recovered = []
    for (const [n, delay] of [180, 180, 180, 970].entries()) {
      await click('Text')
      await p.locator('textarea').fill('Revision ' + n)
      await p.waitForTimeout(delay)
      await p.reload({ waitUntil: 'domcontentloaded' })
      await click('Text')
      recovered.push(Number((await p.locator('textarea').inputValue()) === 'Revision ' + n))
    }
    return recovered
  },
  async smallRun(p, click) {
    await click('Start designing')
    await click('1k')
    await click('Preview')
    const note = await p.locator('.proof-details').innerText()
    return [Number(note.includes('300 gsm') && note.includes('confirm pricing') && note.includes('1,000'))]
  },
  async paper(p, click) {
    await click('Start designing')
    await click('400 gsm')
    await p.locator('.tool-panel input[type=number]').fill('2999')
    await click('Preview')
    const note = await p.locator('.proof-details').innerText()
    return [
      Number(
        note.includes('400 gsm') &&
          note.includes('2,999') &&
          note.includes('confirm pricing') &&
          !note.includes('300 gsm'),
      ),
    ]
  },
}
async function run() {
  const url = await serve()
  browser = await chromium.launch({ channel: 'chrome' })
  for (const [name, scenario] of Object.entries(cases)) {
    const variants = baseline
      ? ['v1']
      : ['full', ...changes.filter((x) => x[4].split(',').includes(name)).map((x) => x[0])]
    for (const id of variants) {
      const p = await browser.newPage({ viewport: { width: 1366, height: 850 } })
      p.setDefaultTimeout(7500)
      p.on('pageerror', (e) => console.error('pageerror', e.message))
      await p.addInitScript((key) => {
        globalThis.__omit = key
      }, id)
      await p.goto(url, { waitUntil: 'domcontentloaded' })
      const click = (t) => p.getByRole('button', { name: t, exact: true }).first().click()
      const score = await scenario(p, click)
      console.log(name, id, score)
      results[name] ??= {}
      results[name][id] = score
      await p.close()
    }
  }
  fs.mkdirSync('tmp/review', { recursive: true })
  fs.writeFileSync(
    'tmp/review/editor-' + (baseline ? 'baseline' : 'ablation') + '.json',
    JSON.stringify(results, null, 2),
  )
  const expected = {
    panelOrder: [0, 0],
    guardExit: [0],
    perLayerPage: [0, 1],
    isolateRender: [0],
    templateColour: [0, 1],
    keepLibrary: [1, 0],
    keyedUndo: [0, 1],
    typingMerge: [1, 0],
    ignoreWhitespace: [0],
    keepTea: [0, 1],
    sideLossCheck: [1, 0],
    slowDraft: [0, 0, 0, 1],
    quoteDisclosure: [0],
  }
  if (!baseline)
    for (const [name, arms] of Object.entries(results)) {
      assert.ok(arms.full.every(Boolean), name + ' must pass with all protections')
      for (const [variant, score] of Object.entries(arms))
        if (variant !== 'full') assert.deepEqual(score, expected[variant], variant + ' outcome')
    }
}
run()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(async () => {
    await browser?.close()
    await server?.close()
  })
