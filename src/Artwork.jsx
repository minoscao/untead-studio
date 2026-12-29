import { useLayoutEffect, useRef } from 'react'
import { colours, panelSize, faceLabels } from './data'
import { panelGeometry, textRisk } from './geometry'

const faces = {
  Classic: '"Times New Roman"',
  Modern: '"DM Sans Variable"',
  Editorial: '"Newsreader Variable"',
  Italic: '"Newsreader Variable"',
  Simple: 'Arial',
  Mono: '"Courier New"',
}
export const fonts = Object.keys(faces)
const cache = new Map()
function imageFor(src) {
  if (!cache.has(src)) {
    const img = new Image()
    img.src = src
    cache.set(src, img)
    if (cache.size > 20) cache.delete(cache.keys().next().value)
  }
  return cache.get(src)
}
export function imageView(file, page) {
  return file?.views?.[page] ?? file
}
// Older drafts only had ink. Stars were solid, the other closed shapes were outlines.
export function shapePaint({ shape, ink, fill }) {
  if (shape === 'line' || (shape === 'star' && fill === undefined)) return { fill: ink, stroke: null }
  return { fill: fill ?? null, stroke: ink }
}
function fileFor(d, a) {
  return imageView(
    d.files.find((f) => f.name === a.file),
    a.page,
  )
}
const tau = Math.PI * 2
function landscape(c, motif, w, h, ink, slot) {
  if (motif === 'none') return
  c.save()
  c.strokeStyle = c.fillStyle = ink
  c.lineWidth = 0.32
  const path = (s) => c.stroke(new Path2D(s))
  const ray = (x, y, r) => {
    c.beginPath()
    c.arc(x, y, r, Math.PI, tau)
    c.fill()
    for (let i = 0; i <= 32; i++) {
      const a = Math.PI + (i * Math.PI) / 32
      const edge = r * (i % 2 ? 2.9 : 3.7)
      c.beginPath()
      c.moveTo(x + Math.cos(a) * (r + 0.7), y + Math.sin(a) * (r + 0.7))
      c.lineTo(x + Math.cos(a) * edge, y + Math.sin(a) * edge)
      c.stroke()
    }
  }
  const branch = (x, y, angle, len) => {
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    c.scale(len / 40, len / 40)
    path('M0 0 Q8 -19 0 -40')
    for (let i = 0; i < 11; i++) {
      c.save()
      c.translate(4 * Math.sin((Math.PI * i) / 11), -i * 3.6)
      c.rotate((i % 2 ? 1 : -1) * (0.75 + i * 0.015))
      if (motif === 'bloom') {
        for (let j = 0; j < 5; j++) {
          c.beginPath()
          c.ellipse(0, -4.7, 1.3, 2.6, 0, 0, tau)
          c.stroke()
          c.rotate(tau / 5)
        }
      } else {
        path('M0 0 Q4 -5 0 -12 Q-3 -6 0 0 M0 0 L0 -10')
      }
      c.restore()
    }
    c.restore()
  }
  if (motif === 'frame') {
    c.strokeRect(3.5, 3.5, w - 7, h - 7)
    c.lineWidth = 0.16
    c.strokeRect(5, 5, w - 10, h - 10)
    for (const x of [9, w - 9])
      for (const y of [9, h - 9]) {
        c.beginPath()
        c.arc(x, y, 2, 0, tau)
        c.stroke()
      }
  } else if (motif === 'waves' || motif === 'lines') {
    c.globalAlpha = 0.7
    for (let i = 0; i < 18; i++) {
      c.beginPath()
      for (let x = -2; x <= w + 2; x += 0.8) {
        const y = h - 2 - i * 0.94 + Math.sin(x * 0.075 + i * 0.13) * 4 + Math.cos(x * 0.14) * 1.3
        c.lineTo(x, y)
      }
      c.stroke()
    }
    c.lineWidth = 0.25
    c.strokeRect(3, 3, w - 6, h - 6)
  } else if (motif === 'sun') {
    ray(w / 2, h * 0.86, Math.min(w * 0.065, h * 0.048))
    c.lineWidth = 0.4
    for (let i = 0; i < 8; i++) c.strokeRect(0, h * 0.86 + i * 1.9, w, 0.02)
    c.strokeRect(4, 4, w - 8, h - 8)
  } else if (motif === 'grove' || motif === 'bloom') {
    c.globalAlpha = 0.78
    for (const side of [1, -1]) {
      c.save()
      if (side < 0) {
        c.translate(w, 0)
        c.scale(-1, 1)
      }
      branch(0, h * 0.68, 0.24, h * 0.62)
      branch(w * 0.3, h + 0.8, -1.15, w * 0.35)
      branch(w * 0.24, -2, -2, w * 0.27)
      c.restore()
    }
  } else if (motif === 'alpine') {
    c.translate(0, slot ? slot[1] + 3 : h * 0.83)
    c.scale(w / 120, 1)
    for (let i = 0; i < 23; i++) {
      c.globalAlpha = 1 - i * 0.03
      path('M-3 -17 L14 -6 L25 -10 L46 -1 L60 -4 L74 -1 L98 -17 L115 -8 L123 -15')
      c.translate(0.02, 1.2)
    }
  } else if (motif === 'coast') {
    const y = slot ? slot[1] - 9 : h * 0.82
    c.save()
    c.translate(0, y)
    c.scale(w / 120, Math.min(1, w / 120))
    c.lineWidth = 0.22
    ray(94, -0.4, 2.85)
    path(
      'M0 -8 Q11 -9 24 -6 L36 -5 L41 -3 L55 -3 L60 -1 L71 -1 L84 0 L120 0 M0 3 L9 2 L15 3 L18 2 L27 2 L24 -4 L42 -1 L43 1 L55 1 L48 3 L34 4 L26 3 L18 6 L0 5 M10 -8 L13 -3 L20 -1 L24 2 M31 -6 L38 -3 L45 -2 L52 1',
    )
    for (let i = 0; i < 90; i++) {
      const x = 4 + ((i * 17.349) % 116),
        y = (i * 2.49) % 9
      path('M' + x + ' ' + y + ' l' + (3 + (i % 12)) + ' ' + Math.sin(i) * 0.35)
    }
    for (let i = 0; i < 28; i++) {
      const x = i * 0.72 + 2
      path('M' + x + ' ' + (-7 + i * 0.11) + ' l1.5 ' + (5 + Math.sin(i * 0.5)))
    }
    c.restore()
    branch(1, y + 21, 0.18, 30)
    branch(w - 1, y + 23, -0.3, 26)
  }
  c.restore()
}
function drawStrip(c, d, pos) {
  const sheet = imageFor('/images/colours.png')
  if (!sheet.naturalWidth) return
  const [x, y] = pos
  c.save()
  c.translate(x, y)
  c.shadowColor = 'rgba(29,21,12,.42)'
  c.shadowBlur = c.getTransform().a * 0.9
  c.shadowOffsetY = c.getTransform().a * 0.86
  c.beginPath()
  for (let i = 0; i < 3; i++) c.roundRect(i * 30, 0, 30, 40, 13)
  c.fillStyle = colours[d.colour][2]
  c.fill()
  c.shadowColor = 'transparent'
  for (let i = 0; i < 3; i++) {
    c.save()
    c.beginPath()
    c.roundRect(i * 30, 0, 30, 40, 13)
    c.clip()
    c.drawImage(sheet, colours[d.colour][3] - 105, 337, 210, 293, i * 30, 0, 30, 40)
    c.restore()
  }
  c.restore()
}
function layer(c, d, a, w) {
  c.save()
  c.translate(a.x, a.y)
  c.rotate((a.angle * Math.PI) / 180)
  let compressed = false,
    width = a.size,
    height = a.size
  if (a.type === 'image') {
    const f = fileFor(d, a)
    if (f) {
      height = (width * f.height) / f.width
      const img = imageFor(f.src)
      if (img.naturalWidth) c.drawImage(img, -width / 2, -height / 2, width, height)
    }
  } else if (a.type === 'text') {
    c.scale(0.1, 0.1)
    c.fillStyle = a.ink
    c.font =
      (a.font === 'Italic' ? 'italic ' : '') +
      (a.bold ? 'bold ' : '') +
      a.size * 10 +
      'px ' +
      faces[a.font] +
      ', "Songti SC", SimSun, serif'
    c.letterSpacing =
      (a.spacing ?? (a.font === 'Classic' ? a.size * 1.6 : a.font === 'Modern' ? a.size * 0.9 : 0)) + 'px'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    const rows = a.text.split('\n')
    const natural = Math.max(...rows.map((s) => c.measureText(s).width / 10), 4)
    compressed = natural > w * 0.92
    width = Math.min(w * 0.92, natural)
    height = rows.length * a.size * 1.16
    rows.forEach((s, i) => c.fillText(s, 0, (i - (rows.length - 1) / 2) * a.size * 11.6, w * 9.2))
  } else {
    const { fill, stroke } = shapePaint(a)
    c.lineWidth = 0.46
    c.scale(a.size / 20, a.size / 20)
    c.beginPath()
    if (a.shape === 'circle') c.arc(0, 0, 9.5, 0, tau)
    if (a.shape === 'box') c.rect(-9.8, -9.8, 19.6, 19.6)
    if (a.shape === 'star')
      for (let i = 0; i < 16; i++) {
        const r = i % 2 ? 3 : 10
        c.lineTo(Math.sin((i * tau) / 16) * r, Math.cos((i * tau) / 16) * r)
      }
    if (a.shape === 'line') {
      c.rect(-10, -0.24, 20, 0.48)
      height = 2
    }
    if (a.shape === 'flower')
      for (let i = 0; i < 7; i++) {
        c.moveTo(2.8, -5)
        c.ellipse(0, -5, 2.8, 5, 0, 0, tau)
        c.rotate(tau / 7)
      }
    c.closePath()
    if (fill) {
      c.fillStyle = fill
      c.fill()
    }
    if (stroke) {
      c.strokeStyle = stroke
      c.lineJoin = 'round'
      c.stroke()
    }
  }
  c.restore()
  return { ...a, width, height, compressed }
}
export function paint(canvas, d, i = 0, res = 10) {
  const p = d.product,
    f = d.faces[i]
  const { w, h, top, radius, holes, slot, pocket } = panelGeometry(p, i)
  canvas.width = Math.round(w * res)
  canvas.height = Math.round(h * res)
  const c = canvas.getContext('2d')
  c.scale(res, res)
  c.beginPath()
  c.roundRect(0, 0, w, h, [top, top, radius, radius])
  c.clip()
  c.fillStyle = f.bg
  c.fillRect(0, 0, w, h)
  landscape(c, f.motif, w, h, f.accent, slot)
  const boxes = f.layers.map((a) => layer(c, d, a, w))
  if (slot) drawStrip(c, d, slot)
  if (pocket) {
    c.fillStyle = f.bg
    c.fillRect(...pocket)
    c.fillStyle = 'rgba(0,0,0,.15)'
    c.fillRect(pocket[0], pocket[1], pocket[2], 0.5)
  }
  c.globalCompositeOperation = 'destination-out'
  // The pocket shadow uses 15% ink. A cutout must always erase fully.
  c.fillStyle = '#000'
  c.beginPath()
  for (const hole of holes) c.roundRect(...hole)
  c.fill()
  return boxes
}
async function ready(d, facesToDraw = d.faces) {
  await Promise.all(
    [
      '/images/colours.png',
      ...new Set(
        facesToDraw
          .flatMap((face) =>
            face.layers.filter((layer) => layer.type === 'image').map((layer) => fileFor(d, layer)?.src),
          )
          .filter(Boolean),
      ),
    ].map((src) => imageFor(src).decode()),
  )
  await Promise.all(
    ['16px "Newsreader Variable"', 'italic 16px "Newsreader Variable"', '16px "DM Sans Variable"'].map((f) =>
      document.fonts.load(f),
    ),
  )
}
export function Artwork({ design, face = 0, res = 7, onDraw, ...props }) {
  const ref = useRef(null),
    fn = useRef(onDraw)
  fn.current = onDraw
  useLayoutEffect(() => {
    let live = true
    const render = () => {
      if (!live || !ref.current) return
      const boxes = paint(ref.current, design, face, res)
      fn.current?.(boxes)
    }
    render()
    ready(design, [design.faces[face]])
      .then(render)
      .catch(() => {})
    return () => {
      live = false
    }
  }, [design.faces[face], design.files, design.colour, design.product, face, res])
  return <canvas ref={ref} className="art" {...props} />
}
export async function riskFaces(d) {
  await ready(d)
  const panel = document.createElement('canvas')
  // paint returns boxes in millimetres, independent of display resolution.
  return d.faces.flatMap((_, i) => (paint(panel, d, i, 2).some((b) => textRisk(d, i, b)) ? [i] : []))
}
export async function proof(d, l) {
  await ready(d)
  const sheet = document.createElement('canvas')
  const count = d.faces.length,
    boxH = d.product === 'door' ? 1010 : 840
  sheet.width = 1680
  sheet.height = boxH * Math.ceil(count / 2)
  const c = sheet.getContext('2d')
  c.fillStyle = '#f6f4ee'
  c.fillRect(0, 0, sheet.width, sheet.height)
  d.faces.forEach((_, i) => {
    const el = document.createElement('canvas')
    paint(el, d, i, 12)
    const [w, h] = panelSize(d.product, i)
    const scale = Math.min(740 / w, (boxH - 150) / h)
    const x = 420 + (i % 2) * 840,
      y = Math.floor(i / 2) * boxH + (boxH - 68) / 2
    c.drawImage(el, x - (w * scale) / 2, y - (h * scale) / 2, w * scale, h * scale)
    c.fillStyle = '#284634'
    c.font = '26px "DM Sans Variable", sans-serif'
    c.textAlign = 'center'
    c.fillText(faceLabels(d.product, l)[i] + '    /    ' + w + ' × ' + h + ' mm', x, y + boxH / 2 - 20)
  })
  let data = sheet.toDataURL('image/png')
  if (data.length > 6800000) {
    const sm = document.createElement('canvas')
    sm.width = 1080
    sm.height = (sheet.height * 1080) / 1680
    sm.getContext('2d').drawImage(sheet, 0, 0, sm.width, sm.height)
    data = sm.toDataURL('image/png')
  }
  return data
}
