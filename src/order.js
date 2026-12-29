import { products, faceLabels, panelSize, price, stockKey, stripsPerUnit } from './data.js'

// Only placed artwork belongs to the customer’s inquiry. The upload library stays local.
export function imageLayers(design) {
  return design.faces.flatMap((face) => face.layers.filter((layer) => layer.type === 'image'))
}

export function orderFiles(design) {
  const names = new Set(imageLayers(design).map((layer) => layer.file))
  return design.files.filter((file) => names.has(file.name))
}

export function orderPayload(d, contact, preview, catalog, customerId) {
  const { id, template, product, quantity, paper, colour, flavour, faces } = d
  const originals = orderFiles(d)
  const files = originals.map(({ name, page, pages, width, height }) => ({
    name,
    page,
    pages,
    width,
    height,
  }))
  return {
    requestId: crypto.randomUUID(),
    customerId,
    ...(d.reorderOf && { reorderOf: d.reorderOf }),
    contact,
    expectedTotal: price(d, catalog).totalCents,
    design: { id, template, product, quantity, paper, colour, flavour, faces, files },
    preview,
    files: originals.map(({ name, data }) => ({ name, data })),
  }
}

// Persist specifications from the same catalogue the editor uses.
export function orderFacts(design, catalog) {
  const product = products[design.product]
  const quote = price(design, catalog)
  const key = stockKey(design)
  const strips = design.quantity * stripsPerUnit(design.product)
  const count = catalog?.stock?.[key]
  return {
    panels: faceLabels(design.product, (en) => en).map((name, i) => ({
      name,
      sizeMm: panelSize(design.product, i),
    })),
    sku: quote.sku,
    inventory: { key, strips, status: count == null ? 'unchecked' : count >= strips ? 'available' : 'short' },
    specifications: {
      finishedMm: product.size,
      flatMm: product.flat,
      paper: 'Fine-textured card',
      capsulesPerUnit: stripsPerUnit(design.product) * 3,
    },
    indicativeAUD: {
      terms: 'EXW China',
      basedOnQuantity: quote.row?.[0] ?? null,
      unitCents: quote.cents,
      totalCents: quote.totalCents,
      total: quote.row ? quote.total : null,
      pendingConfirmation: true,
    },
  }
}
