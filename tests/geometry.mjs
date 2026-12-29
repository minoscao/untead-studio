// Real canvas + real print rules. Drop one branch in memory per new page.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer as httpServer } from 'node:http'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const code = readFileSync('src/geometry.js', 'utf8')
const variants = [
  ['complete', '', 0],
  ['minus inset', 'sx < 3 || sy < 3', 2],
  ['minus arcs', 'sx < r && sy < r', 2],
  ['minus holes and slit', 'holes.some(overlaps)', 4],
  ['minus strip', '!!slot', 2],
  ['minus width', 'box.compressed', 2],
  ['minus ink', 'box.ink.toLowerCase() === bg.toLowerCase()', 2],
  ['front only', 'd.faces.flatMap', 7, 'd.faces.slice(0,1).flatMap'],
  ['minus opacity reset', 'c.fillStyle = "#000";', 0, ''],
]
if (process.argv[2]) variants.unshift(['v1 text rule', 'legacy', 8])
const vite = await createServer({ server: { middlewareMode: true, watch: null, hmr: false } })
const server = httpServer(vite.middlewares)
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const browser = await chromium.launch({ channel: 'chrome' })
try {
  for (const [variant, branch, expectedMisses, replacement] of variants) {
    const page = await browser.newPage()
    if (replacement !== undefined) {
      await page.route('**/src/Artwork.jsx*', async (route) => {
        const response = await route.fetch(),
          source = await response.text()
        assert.ok(source.includes(branch), variant)
        await route.fulfill({ response, body: source.replace(branch, replacement) })
      })
    } else if (branch) {
      let body = code.replace(branch, 'false')
      if (branch === 'legacy') {
        const old = readFileSync(process.argv[2] + '/src/Studio.jsx', 'utf8')
        const rule = old.slice(old.indexOf('function textRisk('), old.indexOf('function Preview('))
        body = code.slice(0, code.indexOf('function textRisk(')) + rule
      }
      assert.notEqual(body, code, branch)
      await page.route('**/src/geometry.js*', (route) =>
        route.fulfill({ contentType: 'text/javascript', body }),
      )
    }
    await page.goto('http://127.0.0.1:' + server.address().port + '/', { waitUntil: 'domcontentloaded' })
    const result = await page.evaluate(
      async (control) => {
        const { makeDesign, typeLayer, templates, productIds } = await import('/src/data.js')
        const { paint, riskFaces } = await import('/src/Artwork.jsx')
        const fixtures = [
          ['left trim', 'tent', 0, 3, 14],
          ['rotated trim', 'fold', 3, 60, 8, 'ROTATED', 90],
          ['left arc', 'door', 0, 6, 6],
          ['right arc', 'door', 1, 98, 6],
          ['slit front', 'door', 0, 87, 36.25],
          ['slit back', 'door', 1, 17, 36.25],
          ['peg', 'hang', 0, 60, 10.5],
          ['round hole', 'door', 1, 52, 36],
          ['blister', 'tent', 0, 60, 48],
          ['inside blister', 'fold', 2, 60, 38],
          ['long latin', 'tent', 0, 60, 15, 'X'.repeat(280)],
          ['long chinese', 'tent', 1, 60, 35, '山海'.repeat(60)],
          ['white on white', 'tent', 0, 60, 15, 'A', 0, '#ffffff'],
          ['same ink', 'gift', 1, 46, 20, '礼', 0, '#FFFFFF'],
        ]
        const safe = [
          ['opposite slot', 'fold', 3, 60, 38],
          ['back of strip', 'tent', 1, 60, 48],
          ['left of slit', 'door', 0, 17, 36.25],
          ['right of slit', 'door', 1, 87, 36.25],
          ['clear of peg', 'hang', 1, 60, 33],
          ['short title', 'tent', 0, 60, 15, 'LINDQUAY HOUSE'],
        ]
        const missed = [],
          falseAlarms = [],
          pixels = []
        const panel = document.createElement('canvas')
        for (const row of [...fixtures, ...safe]) {
          const [name, id, i, x, y, text = 'X', angle = 0, ink = '#000000'] = row
          const d = makeDesign(id, 0, true),
            face = d.faces[i]
          face.bg = '#ffffff'
          face.layers = [{ ...typeLayer(text, x, y, text.length > 1 ? 6 : 2, ink, 'Simple'), angle }]
          const indices = await riskFaces(d)
          if (fixtures.includes(row)) {
            if (indices.length !== 1 || indices[0] !== i) missed.push(name)
          } else if (indices.length) falseAlarms.push(name)
          if (
            control &&
            [
              'left arc',
              'right arc',
              'slit front',
              'slit back',
              'peg',
              'round hole',
              'left of slit',
              'right of slit',
            ].includes(name)
          ) {
            paint(panel, d, i, 12)
            pixels.push(
              panel.getContext('2d').getImageData(Math.round(x * 12), Math.round(y * 12), 1, 1).data[3],
            )
          }
        }
        const templateAlerts = []
        for (const id of productIds)
          for (const [i] of templates.entries()) {
            if ((await riskFaces(makeDesign(id, i))).length) templateAlerts.push([id, i])
          }
        return { missed, falseAlarms, pixels, templateAlerts }
      },
      !branch || variant === 'minus opacity reset',
    )
    console.log(variant, JSON.stringify(result))
    await page.close()
    assert.equal(result.missed.length, expectedMisses, variant)
    assert.deepEqual(result.falseAlarms, [])
    assert.deepEqual(result.templateAlerts, [])
    if (!branch) assert.deepEqual(result.pixels, [0, 0, 0, 0, 0, 0, 255, 255])
    if (variant === 'minus opacity reset') assert.equal(result.pixels[2], 217)
  }
} finally {
  await browser.close()
  server.close()
  await vite.close()
}
