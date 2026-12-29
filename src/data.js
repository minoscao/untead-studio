// Measurements are millimetres. Panel sizes are distinct from the flat stock.
export const products = {
  tent: {
    title: ['Tent card', '桌立卡'],
    image: 347,
    flat: '120 × 258',
    size: '120 × 60 × 79.5',
    panel: [120, 85],
    slot: [15, 35],
    desc: ['Guest rooms & cafés', '酒店客房与咖啡馆'],
    template: 0,
    tier: 1,
  },
  hang: {
    title: ['Hang card', '吊挂卡'],
    image: 1357,
    flat: '120 × 120',
    size: '120 × 120',
    panel: [120, 120],
    slot: [15, 64],
    desc: ['Retail displays & souvenirs', '零售陈列与纪念品'],
    template: 4,
    tier: 0,
  },
  fold: {
    title: ['Folded card', '对折卡'],
    image: 411,
    flat: '251 × 85',
    size: '120 × 85 × 11',
    panel: [120, 85],
    slot: [15, 22.5],
    desc: ['Welcome notes & favours', '迎宾卡与婚礼回礼'],
    template: 2,
    tier: 0,
  },
  gift: {
    title: ['Gift box', '五条装礼盒'],
    image: 1508,
    flat: '223 × 353',
    size: '95 × 64 × 44–66',
    panel: [95, 65.8],
    desc: ['Gifts & retail · 15 cups', '商务礼赠与零售 · 15 杯'],
    template: 5,
    tier: 2,
  },
  flat: {
    title: ['Flat card', '平卡'],
    image: 509,
    flat: '116 × 94',
    size: '116 × 94',
    panel: [116, 94],
    slot: [13, 40],
    desc: ['Conferences & events', '会议与活动'],
    template: 3,
    tier: 0,
  },
  door: {
    title: ['Door hanger', '门挂卡'],
    image: 49,
    flat: '134 × 174',
    size: '104 × 145 × 13',
    panel: [104, 145],
    slot: [7, 105],
    desc: ['Turndown service', '酒店夜床服务'],
    template: 1,
    tier: 1,
  },
}
export const productIds = Object.keys(products)
export const motifs = ['none', 'coast', 'grove', 'waves', 'alpine', 'sun', 'bloom', 'lines', 'frame']
export const templates = [
  {
    name: ['Coastal retreat', '海岸日落'],
    title: 'LINDQUAY HOUSE',
    note: 'A cup by the sea',
    bg: '#153628',
    ink: '#ecc47d',
    motif: 'coast',
    font: 'Classic',
    colour: 'white',
    product: 'tent',
  },
  {
    name: ['Olive grove', '橄榄园'],
    title: 'Casa Olmaia',
    note: 'VAL D’ORCIA  •  TOSCANA',
    bg: '#f6f0d9',
    ink: '#3b523c',
    motif: 'grove',
    font: 'Editorial',
    colour: 'teal',
    product: 'tent',
  },
  {
    name: ['Riviera', '蔚蓝海岸'],
    title: 'Rive Claire',
    note: 'MAISON DE PARIS',
    bg: '#f7f1e7',
    ink: '#2d4762',
    motif: 'waves',
    font: 'Italic',
    colour: 'blue',
    product: 'fold',
  },
  {
    name: ['Alpine air', '远山'],
    title: 'FIRNHAUS',
    note: 'SWISS ALPS',
    bg: '#d6e5e5',
    ink: '#2c4656',
    motif: 'alpine',
    font: 'Modern',
    colour: 'white',
    product: 'hang',
  },
  {
    name: ['Summer sun', '盛夏'],
    title: 'KOPI NALASARI',
    note: 'CANGGU  ·  BALI',
    bg: '#d97353',
    ink: '#4c271d',
    motif: 'sun',
    font: 'Classic',
    colour: 'white',
    product: 'hang',
  },
  {
    name: ['In bloom', '花园婚礼'],
    title: 'Sofia & Luca',
    note: 'CHIANTI   •   ITALIA',
    bg: '#f2d7d3',
    ink: '#6f3443',
    motif: 'bloom',
    font: 'Italic',
    colour: 'white',
    product: 'gift',
  },
  {
    name: ['Midnight', '午夜'],
    title: 'NORTHVANE',
    note: 'AMSTERDAM  /  SUMMIT',
    bg: '#162644',
    ink: '#f1ead9',
    motif: 'lines',
    font: 'Modern',
    colour: 'blue',
    product: 'flat',
  },
  {
    name: ['The Marlowe', '庄园'],
    title: 'THE MARLOWE',
    note: 'BOUTIQUE HOTEL',
    bg: '#571f26',
    ink: '#ffddae',
    motif: 'frame',
    font: 'Classic',
    colour: 'white',
    product: 'door',
  },
]
export const colours = {
  grey: ['Grey', '灰色', '#999896', 204],
  red: ['Brick red', '砖红', '#c86658', 521],
  teal: ['Teal', '青色', '#85babb', 837],
  white: ['White', '白色', '#fefdfb', 1153],
  blue: ['Light blue', '浅蓝', '#b2cce4', 1469],
}
export const flavours = {
  jasmine: ['Jasmine Green Tea', '茉莉绿茶'],
  peach: ['Peach Oolong', '蜜桃乌龙'],
  citrus: ['Citrus Pu-erh', '青柑普洱'],
  white: ['Shoumei White Tea', '寿眉白茶'],
  rose: ['Rose', '玫瑰'],
  mix: ['All five · equal mix', '五款均分'],
}
export const tiers = [
  [
    [1000, 3.15, 3.75],
    [2000, 2.8, 3.25],
    [5000, 2.45, 2.6],
    [10000, 2.35, 2.45],
    [50000, 2.15, 2.25],
  ],
  [
    [1000, 3.55, 5.85],
    [2000, 3.25, 4.25],
    [5000, 2.6, 3.15],
    [10000, 2.4, 2.7],
    [50000, 2.25, 2.4],
  ],
  [
    [1000, 13.6, 16.65],
    [5000, 12, 13.4],
    [10000, 11.35, 12.35],
    [50000, 10.75, 11.4],
  ],
]
export const fmt = (n) => n.toLocaleString('en-AU', { maximumFractionDigits: 2 })
export const range = (row, q = 1) =>
  'A$' +
  row
    .slice(1)
    .map((v) =>
      (v * q).toLocaleString('en-AU', { minimumFractionDigits: q === 1 ? 2 : 0, maximumFractionDigits: 2 }),
    )
    .join('–')
export const validQty = (q) => Number.isInteger(q) && q >= 1000 && q <= 1000000
export function price(d) {
  if (!validQty(d.quantity)) return null
  const row = tiers[products[d.product].tier].findLast((a) => d.quantity >= a[0])
  return {
    row,
    total: range(row, d.quantity),
    unit: range(row),
    approx:
      d.quantity !== row[0] ||
      d.paper === 400 ||
      (row[0] === 1000 && d.product !== 'gift' && d.flavour !== 'mix'),
  }
}
export function quoteNote(d, l) {
  const quote = price(d)
  if (!quote) return ''
  if (d.product !== 'gift' && d.quantity < 2000)
    return l(
      'Small run, subject to confirmation. The 1,000-strip estimate assumes 300 gsm card and an equal mix of all five teas.',
      '小单需另行核价。参考价按 1,000 条、300 克纸、五种茶均分计算。',
    )
  if (!quote.approx) return ''
  const count = fmt(quote.row[0])
  const unit = d.product === 'gift' ? 'boxes' : 'strips'
  return l(
    `Based on the rate for ${count} ${unit}. We’ll confirm the price for your paper and quantity.`,
    `按 ${count} ${d.product === 'gift' ? '盒' : '条'}的单价估算，纸张和数量需另行核价。`,
  )
}
export function hasArtwork(design) {
  return design.faces.some(
    (face) =>
      face.motif !== 'none' || face.layers.some((layer) => layer.type !== 'text' || layer.text.trim()),
  )
}
export const maxSize = (type) => ({ image: 270, text: 28, shape: 108 })[type]
export const panelSize = (product, face = 0) =>
  product === 'gift' && face === 1 ? [93, 43] : products[product].panel
export const faceLabels = (id, l) =>
  id === 'fold'
    ? [l('Cover', '封面'), l('Inside left', '内左'), l('Inside right', '内右'), l('Back', '背面')]
    : id === 'gift'
      ? [l('Lid', '盒盖'), l('Front', '正面')]
      : [l('Front', '正面'), l('Back', '背面')]
export const stripOn = (p, f) => p !== 'gift' && f === (p === 'fold' ? 2 : 0)
// Centre of the space available above the strip or below the hanging hole.
export function designCentre(product, i) {
  const [w, h] = panelSize(product, i)
  const slot = stripOn(product, i)
  const top = product === 'door' ? 53 : product === 'hang' ? 16 : 0
  const bottom = slot ? products[product].slot[1] : h
  if (product === 'fold' && i === 2) return [w / 2, 11]
  return [w / 2, (top + bottom) / 2]
}
// For each new panel, the old panel it inherits. Only the folded card has inner panels.
function panelSources(d, product) {
  if (d.product === product) return d.faces.map((_, i) => i)
  if (product === 'fold') return [0, null, null, 1]
  return [0, d.product === 'fold' ? 3 : 1]
}
export function losesFaces(d, product) {
  const kept = panelSources(d, product)
  return d.faces.some((face, i) => !kept.includes(i) && (face.layers.length || face.motif !== 'none'))
}
export function typeLayer(text, x, y, size, ink, font) {
  return { id: crypto.randomUUID(), type: 'text', text, x, y, size, ink, font, angle: 0 }
}
export function makeDesign(product = 'tent', index = products[product].template, blank = false) {
  const t = templates[index]
  const faces = faceLabels(product, (a) => a).map((_, i) => {
    const [w, h] = panelSize(product, i)
    const layers = []
    const ink = t.ink
    if (!blank) {
      const has = stripOn(product, i)
      const [, mid] = designCentre(product, i)
      if (i === 0) {
        const hero = has && t.motif === 'coast'
        const s = ((['Italic', 'Editorial'].includes(t.font) ? 10 : 7) * w) / 120
        layers.push(typeLayer(t.title, w / 2, mid - (hero ? 6 : 3), s, ink, t.font))
        if (!hero) layers.push(typeLayer(t.note, w / 2, mid + 7, 3.3, ink, 'Modern'))
      } else if (i === 1) {
        layers.push(
          typeLayer(
            product === 'gift' ? t.title : 'Enjoy a moment of calm.',
            w / 2,
            mid - 5,
            6.4,
            ink,
            'Italic',
          ),
        )
        layers.push(
          typeLayer(
            product === 'gift' ? 'A GIFT OF TEA' : 'PEEL  •  POUR  •  STIR',
            w / 2,
            mid + 6,
            3.1,
            ink,
            'Modern',
          ),
        )
      }
    }
    return {
      bg: blank ? '#fffdf7' : t.bg,
      accent: ink,
      motif: blank || i > 1 || (i === 1 && product === 'gift') ? 'none' : t.motif,
      layers,
    }
  })
  return {
    id: crypto.randomUUID(),
    product,
    template: blank ? null : index,
    paper: 300,
    quantity: product === 'gift' ? 1000 : 2000,
    flavour: product === 'gift' ? 'mix' : 'jasmine',
    colour: t.colour,
    faces,
    files: [],
  }
}
export function reformat(d, product) {
  const faces = panelSources(d, product).map((source, i) => {
    if (source === null) return { ...d.faces[0], motif: 'none', layers: [] }
    const old = d.faces[source]
    const [w, h] = panelSize(product, i),
      [ow, oh] = panelSize(d.product, source)
    const [, oldY] = designCentre(d.product, source)
    const [, newY] = designCentre(product, i)
    return {
      ...old,
      layers: old.layers.map((a) => {
        const background = a.type === 'image' && a.size >= ow * 0.9
        return {
          ...a,
          x: (a.x * w) / ow,
          y: background ? (a.y * h) / oh : Math.max(2, Math.min(h - 2, newY + ((a.y - oldY) * w) / ow)),
          size: (a.size * w) / ow,
        }
      }),
    }
  })
  return { ...d, product, faces }
}
