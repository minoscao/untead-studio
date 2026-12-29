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

test('product tiers and small order estimates', () => {
  for (const id of productIds) {
    const d = makeDesign(id)
    assert.equal(d.paper, 300)
    assert.equal(d.quantity, id === 'gift' ? 1000 : 2000)
    assert.equal(price(d).approx, false)
  }
  for (const invalid of [999, '5000', 2000.25, NaN, 1000001]) assert.equal(validQty(invalid), false)
  const tent = makeDesign('tent')
  assert.equal(price(tent).total, 'A$6,500–8,500')
  assert.equal(price({ ...tent, quantity: 2800 }).total, 'A$9,100–11,900')
  assert.equal(price({ ...tent, quantity: 2800 }).approx, true)
  assert.equal(price({ ...tent, quantity: 1000 }).approx, true)
  assert.equal(price({ ...tent, paper: 400 }).approx, true)
  assert.equal(price({ ...makeDesign('hang'), quantity: 5000 }).total, 'A$12,250–13,000')
  assert.equal(price(makeDesign('gift')).total, 'A$13,600–16,650')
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
