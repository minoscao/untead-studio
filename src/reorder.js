import { colours, faceLabels, flavours, motifs, productIds, templates, validQty } from './data.js'
import { imageLayers } from './order.js'
import { readArtwork, changePage } from './storage.js'

function requireArtwork(ok) {
  if (!ok) throw new Error('This order could not be restored with all its original artwork.')
}

const paint = (value) => typeof value === 'string' && /^#[a-f\d]{6}$/i.test(value)

// Copy editor fields only. Order snapshots can also contain contact, price and inventory data.
function copyLayer(layer) {
  const { type, x, y, size, angle = 0, ink, fill } = layer
  requireArtwork([x, y, size, angle].every(Number.isFinite) && size > 0)
  const base = { id: crypto.randomUUID(), type, x, y, size, angle }
  if (type === 'image') {
    const { file, page } = layer
    requireArtwork(typeof file === 'string' && (page == null || (Number.isInteger(page) && page > 0)))
    return { ...base, file, page }
  }
  if (type === 'text') {
    const { font, text, bold, spacing } = layer
    requireArtwork(typeof text === 'string' && text.length <= 280 && paint(ink))
    requireArtwork(['Classic', 'Modern', 'Editorial', 'Italic', 'Simple', 'Mono'].includes(font))
    requireArtwork(spacing == null || Number.isFinite(spacing))
    return { ...base, text, font, ink, bold: !!bold, spacing }
  }
  const { shape } = layer
  requireArtwork(type === 'shape' && ['star', 'flower', 'circle', 'box', 'line'].includes(shape))
  requireArtwork((ink == null || paint(ink)) && (fill == null || paint(fill)) && (ink || fill))
  // Preserve undefined for legacy solid stars and null for an explicitly empty fill.
  return { ...base, shape, ink, fill }
}

function copyFace({ bg, accent, motif, customBackground, layers }) {
  requireArtwork(paint(bg) && paint(accent) && motifs.includes(motif) && Array.isArray(layers))
  return { bg, accent, motif, customBackground: !!customBackground, layers: layers.map(copyLayer) }
}

export async function restoreDesign(order, getFile) {
  requireArtwork(typeof order?.id === 'string' && order.id && order.design)
  const { product, quantity, paper, flavour, colour, template, faces } = order.design
  requireArtwork(productIds.includes(product) && validQty(quantity) && [300, 400].includes(paper))
  requireArtwork(typeof colour === 'string' && Object.hasOwn(colours, colour))
  requireArtwork(typeof flavour === 'string' && (Object.hasOwn(flavours, flavour) || flavour === 'mix'))
  requireArtwork(Array.isArray(faces) && faces.length === faceLabels(product, (en) => en).length)
  const design = {
    id: crypto.randomUUID(),
    reorderOf: order.id,
    product,
    quantity,
    paper,
    flavour,
    colour,
    template: Number.isInteger(template) && templates[template] ? template : null,
    faces: faces.map(copyFace),
    files: [],
  }

  const layers = imageLayers(design)
  const names = new Set(layers.map((layer) => layer.file))
  requireArtwork(Array.isArray(order.files) && order.files.length === names.size && names.size <= 3)
  requireArtwork(new Set(order.files.map((file) => file.storedAs)).size === names.size)
  for (const { name, storedAs, size, mime } of order.files) {
    requireArtwork(
      names.delete(name) && typeof storedAs === 'string' && /^artwork-[123]\.(?:pdf|jpg|png)$/.test(storedAs),
    )
    const blob = await getFile(storedAs)
    requireArtwork(blob instanceof Blob && blob.size === size)

    // Rebuild safe local previews from the stored bytes, never from saved preview URLs.
    const metadata = order.design.files?.find((item) => item.name === name)
    const used = layers.filter((layer) => layer.file === name)
    const current = metadata?.page ?? used[0].page ?? 1
    const file = await readArtwork(new File([blob], name), current)
    requireArtwork(file.data.startsWith('data:' + mime + ';base64,'))
    requireArtwork(metadata?.pages == null || metadata.pages === file.pages)
    const references = new Set(used.map((layer) => layer.page ?? current))
    for (const page of references) {
      if (page === current) continue
      const { src, width, height } = await changePage(file, page)
      file.views ??= {}
      file.views[page] = { src, width, height }
    }
    design.files.push(file)
  }
  return design
}
