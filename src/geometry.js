import { panelSize, products, stripOn } from './data.js'

// One layout in millimetres for rendering and text checks. All faces are
// viewed upright, so the slit changes sides when turning the hanger over.
export function panelGeometry(product, face) {
  const [w, h] = panelSize(product, face)
  const door = product === 'door'
  const radius = product === 'hang' ? 6 : product === 'flat' ? 2 : 0
  const top = door ? 40 : radius
  const holes = door
    ? [
        [35.5, 19.5, 33, 33, 16.5],
        [face === 0 ? 52 : 0, 36, 52, 0.5, 0],
      ]
    : product === 'hang'
      ? [
          [44, 7.5, 32, 6, 3],
          [55.5, 6, 9, 9, 4.5],
        ]
      : []
  const slot = stripOn(product, face) ? products[product].slot : null
  const pocket = door && face === 0 ? [3, 129, 98, 16] : null
  return { w, h, top, radius, holes, slot, pocket }
}

// Include a 1 mm clearance around the 90 × 40 mm strip.
export const stripReserve = ([x, y]) => [x - 1, y - 1, 92, 42]

export function textRisk(design, face, box) {
  if (box.type !== 'text' || !box.text.trim()) return false
  if (box.compressed) return true
  const { bg, layers } = design.faces[face]
  if (box.ink.toLowerCase() === bg.toLowerCase() && !layers.some((a) => a.type === 'image')) return true

  const { w, h, top, radius, holes, slot, pocket } = panelGeometry(design.product, face)
  const theta = (box.angle * Math.PI) / 180
  const cos = Math.cos(theta),
    sin = Math.sin(theta)
  const xs = [],
    ys = []
  // Test rotated corners against the actual top and bottom arcs, inset 3 mm.
  for (const u of [-box.width / 2, box.width / 2]) {
    for (const v of [-box.height / 2, box.height / 2]) {
      const x = box.x + u * cos - v * sin,
        y = box.y + u * sin + v * cos
      const sx = Math.min(x, w - x),
        sy = Math.min(y, h - y)
      if (sx < 3 || sy < 3) return true
      const r = y < h / 2 ? top : radius
      if (sx < r && sy < r && Math.hypot(r - sx, r - sy) > r - 3) return true
      xs.push(x)
      ys.push(y)
    }
  }
  // Conservative rectangular envelopes for the holes, pocket and blister.
  const overlaps = ([x, y, width, height]) =>
    Math.min(...xs) < x + width && Math.max(...xs) > x && Math.min(...ys) < y + height && Math.max(...ys) > y
  if (holes.some(overlaps) || (pocket && overlaps(pocket))) return true
  return !!slot && overlaps(stripReserve(slot))
}
