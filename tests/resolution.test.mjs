import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { imageResolution, resolutionWarnings } from '../src/resolution.js'

const image = {
  name: 'photo.jpg',
  data: 'data:image/jpeg;base64,source',
  src: 'data:image/webp;base64,preview',
  width: 2000,
  height: 1000,
  originalWidth: 4000,
  originalHeight: 2000,
}
const layer = (size) => ({ type: 'image', file: image.name, size })

test('PPI follows the original pixel dimensions and placed width, with an inclusive 300 ppi target', () => {
  assert.deepEqual(imageResolution(image, 200), {
    width: 4000,
    height: 2000,
    ppi: 508,
    targetWidth: 2363,
    low: false,
  })
  const icon = { ...image, originalWidth: 300, originalHeight: 150 }
  assert.equal(imageResolution(icon, 25.4).low, false)
  assert.equal(imageResolution(icon, 25.41).low, true)
  assert.equal(imageResolution(icon, 25.41).targetWidth, 301)
  assert.equal(imageResolution(icon, 12.7).ppi, 600)
  assert.equal(imageResolution(icon, 0), null)
  assert.equal(imageResolution({ ...image, data: 'data:application/pdf;base64,pdf' }, 120), null)
})

test('check each placement, omit unused originals, and report each affected face once', () => {
  const photo = { ...image, originalWidth: 900, originalHeight: 450 }
  const design = {
    files: [photo, { ...photo, name: 'unused.png', originalWidth: 40 }],
    faces: [
      { layers: [layer(40)] },
      { layers: [layer(100), layer(120)] },
      { layers: [{ type: 'text', size: 100 }] },
      { layers: [{ ...layer(90), angle: 90 }] },
    ],
  }
  assert.deepEqual(resolutionWarnings(design), { low: [1, 3], unknown: [] })
  design.faces[1].layers = []
  assert.deepEqual(resolutionWarnings(design), { low: [3], unknown: [] })
})

test('legacy drafts distinguish original images from resized previews with unknown source resolution', () => {
  const legacy = { ...image, originalWidth: undefined, originalHeight: undefined }
  assert.equal(imageResolution({ ...legacy, src: legacy.data }, 200).ppi, 254)
  assert.deepEqual(resolutionWarnings({ files: [legacy], faces: [{ layers: [layer(200)] }] }), {
    low: [],
    unknown: [0],
  })
})

test('ablation: using the web preview width produces a false warning at 200 mm', async () => {
  const source = await readFile(new URL('../src/resolution.js', import.meta.url), 'utf8')
  const variant = source.replace('file.originalWidth ??', 'file.width ??')
  assert.notEqual(variant, source)
  const control = await import('data:text/javascript;base64,' + Buffer.from(variant).toString('base64'))
  const design = { files: [image], faces: [{ layers: [layer(100)] }, { layers: [layer(200)] }] }
  assert.deepEqual(resolutionWarnings(design).low, [])
  assert.deepEqual(control.resolutionWarnings(design).low, [1])
})
