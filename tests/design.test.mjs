import test from 'node:test'
import assert from 'node:assert/strict'
import {
  productIds,
  products,
  templates,
  makeDesign,
  stripOn,
  price,
  faceLabels,
  validQty,
  reformat,
  losesFaces,
} from '../src/data.js'

test('only a configured SKU and matching quantity break produce AUD prices', () => {
  for (const id of productIds) {
    const d = makeDesign(id)
    assert.equal(price(d).totalCents, null)
    assert.equal(price(d, {}, (en, zh) => zh).total, '询价确认')
  }
  for (const invalid of [999, '5000', 2000.25, NaN, 1000001]) assert.equal(validQty(invalid), false)
  const d = makeDesign('tent')
  const catalog = {
    prices: {
      'tent.300.jasmine.white': [
        [2000, 203],
        [4999, 155],
      ],
    },
  }
  assert.equal(price(d, catalog).total, 'A$4,060.00')
  assert.equal(price({ ...d, quantity: 4998 }, catalog).cents, 203)
  assert.equal(price({ ...d, quantity: 4999 }, catalog).totalCents, 774845)
  for (const other of [
    { product: 'fold' },
    { paper: 400 },
    { flavour: 'peach' },
    { colour: 'red' },
    { quantity: 1999 },
  ]) {
    assert.equal(price({ ...d, ...other }, catalog).totalCents, null)
  }
})

test('a folded card carries the second outer panel through a round trip and warns for inner artwork', () => {
  for (const product of productIds.filter((id) => id !== 'fold')) {
    const original = makeDesign(product)
    const back = original.faces[1].layers[0]
    back.text = 'Made in our studio'
    const folded = reformat(original, 'fold')
    assert.equal(folded.faces[3].layers[0].id, back.id)
    assert.equal(losesFaces(folded, product), false)
    const again = reformat(folded, product)
    assert.equal(again.faces[1].layers[0].text, back.text)
    assert.ok(Math.abs(again.faces[1].layers[0].y - back.y) < 1e-6)
    for (const index of [1, 2]) {
      folded.faces[index].layers.push({ ...back })
      assert.equal(losesFaces(folded, product), true)
      folded.faces[index].layers.pop()
    }
  }
})

test('all formats and templates use the intended printable panels', () => {
  for (const id of productIds)
    for (let n = 0; n < templates.length; n++) {
      const d = makeDesign(id, n)
      assert.equal(d.faces.length, faceLabels(id, (a) => a).length)
      assert.equal(d.faces.filter((_, i) => stripOn(id, i)).length, id === 'gift' ? 0 : 1)
      const slot = products[id].slot
      if (slot) {
        assert.ok(slot[0] + 90 <= products[id].panel[0])
        assert.ok(slot[1] + 40 <= products[id].panel[1])
      }
      assert.ok(d.faces[0].layers.length > 0)
      const switched = reformat(d, 'fold')
      assert.equal(switched.faces[0].layers[0].text, d.faces[0].layers[0].text)
      assert.equal(switched.faces.length, 4)
      assert.equal(stripOn(switched.product, 2), true)
    }
})
