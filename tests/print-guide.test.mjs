import test from 'node:test'
import assert from 'node:assert/strict'
import { productIds, faceLabels } from '../src/data.js'
import { panelGeometry } from '../src/geometry.js'
import { guideSvg } from '../src/guideGeometry.js'

const faces = productIds.flatMap((id) =>
  faceLabels(id, (en) => en).map((_, side) => ({
    id,
    side,
    key: id + side,
    layout: panelGeometry(id, side),
  })),
)

test('all 14 layout guides use actual face dimensions and 3 mm inset contours', () => {
  const sizes = {
    tent: [120, 85],
    hang: [120, 120],
    fold: [120, 85],
    gift: [95, 65.8],
    flat: [116, 94],
    door: [104, 145],
  }
  assert.equal(faces.length, 14)
  for (const { id, key, layout } of faces) {
    const [w, h] = key === 'gift1' ? [93, 43] : sizes[id]
    const svg = guideSvg(layout)
    assert.ok(svg.includes(`width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}"`), key)
    const outer = { door: 40, hang: 6, flat: 2 }[id] ?? 0
    const inner = Math.max(3, outer)
    assert.ok(svg.includes(`id="trim" d="M${outer} 0 H${w - outer}`), key)
    assert.ok(svg.includes(`id="safe" d="M${inner} 3 H${w - inner}`), key)
    if (outer > 3) assert.ok(svg.includes(`a${outer - 3} ${outer - 3} 0 0 1`), key)
  }
})

test('guide covers the capsule reserve, the front pocket and the mirrored hanger slit', () => {
  const strip = { tent0: [14, 34], hang0: [14, 63], fold2: [14, 21.5], flat0: [12, 39], door0: [6, 104] }
  for (const { id, side, key, layout } of faces) {
    const svg = guideSvg(layout)
    if (strip[key]) {
      const [x, y] = strip[key]
      assert.ok(
        svg.includes(`id="strip" x="${x}" y="${y}" width="92" height="${key === 'door0' ? 41 : 42}"`),
        key,
      )
    } else assert.doesNotMatch(svg, /id="strip"/)
    assert.equal(svg.includes('id="pocket" x="3" y="129" width="98" height="16"'), key === 'door0')
    if (id === 'door') {
      assert.match(svg, /id="cutout-0" x="35.5" y="19.5" width="33" height="33"/)
      assert.ok(svg.includes(`id="cutout-1" x="${side === 0 ? 52 : 0}" y="36" width="52" height="0.5"`))
    } else if (id === 'hang') {
      assert.match(svg, /id="cutout-0" x="44" y="7.5" width="32" height="6"/)
      assert.match(svg, /id="cutout-1" x="55.5" y="6" width="9" height="9"/)
    } else assert.doesNotMatch(svg, /id="cutout-/)
  }
})

test('guide ablations change precisely the affected faces', () => {
  for (const [name, remove, affected] of [
    [
      'use first face only',
      (_, id) => panelGeometry(id, 0),
      ['tent1', 'hang1', 'fold2', 'gift1', 'flat1', 'door1'],
    ],
    ['strip', (g) => ({ ...g, slot: null }), ['tent0', 'hang0', 'fold2', 'flat0', 'door0']],
    ['pocket', (g) => ({ ...g, pocket: null }), ['door0']],
    ['holes', (g) => ({ ...g, holes: [] }), ['hang0', 'hang1', 'door0', 'door1']],
    [
      'rounded corners',
      (g) => ({ ...g, top: 0, radius: 0 }),
      ['hang0', 'hang1', 'flat0', 'flat1', 'door0', 'door1'],
    ],
  ]) {
    const changed = faces.filter(({ id, layout }) => guideSvg(layout) !== guideSvg(remove(layout, id)))
    assert.deepEqual(changed.map((f) => f.key).sort(), affected.sort(), name)
  }
})
