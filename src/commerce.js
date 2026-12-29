// Inventory is shared between card formats. Sell prices belong to one exact SKU.
export const skuKey = ({ product, paper, flavour, colour }) => [product, paper, flavour, colour].join('.')
export const stockKey = ({ flavour, colour }) => [flavour, colour].join('.')
export const stripsPerUnit = (product) => (product === 'gift' ? 5 : 1)
export const presets = [1000, 2000, 5000, 10000, 50000]
export const validQty = (q) => Number.isInteger(q) && q >= 1000 && q <= 1000000
export const fmt = (n) => n.toLocaleString('en-AU', { maximumFractionDigits: 2 })
export const findRate = (rows, quantity) => rows?.findLast(([minimum]) => quantity >= minimum) ?? null
export const quantities = (d, catalog) => {
  const breaks = catalog.prices?.[skuKey(d)]?.map(([n]) => n) || []
  return [...new Set([...presets, ...breaks])].sort((a, b) => a - b)
}
const money = (cents) =>
  'A$' + (cents / 100).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function price(d, catalog = {}, l = (en) => en) {
  if (!validQty(d.quantity)) return null
  const sku = skuKey(d)
  const row = findRate(catalog.prices?.[sku], d.quantity)
  const cents = row?.[1] ?? null
  const totalCents = row ? cents * d.quantity : null
  const pending = l('Quote on request', '询价确认')
  return {
    sku,
    row,
    cents,
    totalCents,
    total: row ? money(totalCents) : pending,
    unit: row ? money(cents) : pending,
  }
}

export function quoteNote(d, l, catalog = {}) {
  const quote = price(d, catalog, l)
  if (!quote) return ''
  const count = fmt(d.quantity)
  const unit = d.product === 'gift' ? l('boxes', '盒') : l('strips', '条')
  if (!quote.row)
    return l(
      `We’ll confirm pricing for ${count} ${unit} on ${d.paper} gsm card after you submit your request.`,
      `请提交询价，我们会核实 ${count} ${unit}、${d.paper} 克纸的价格。`,
    )
  return l(
    `Rate for ${fmt(quote.row[0])}+ ${unit} on ${d.paper} gsm card.`,
    `适用 ${fmt(quote.row[0])} ${unit}起、${d.paper} 克纸的单价。`,
  )
}

export function quantityLabel(d, l) {
  const compact = (n) => (n % 1000 === 0 ? n / 1000 + 'K' : fmt(n))
  const n = compact(d.quantity)
  const s = compact(d.quantity * stripsPerUnit(d.product))
  return d.product === 'gift'
    ? l(`${n} boxes · ${s} strips (3 capsules/strip)`, `${n} 盒 · ${s} 条（每条 3 颗胶囊）`)
    : l(`${s} strip (3 capsules/strip)`, `${s} 条（每条 3 颗胶囊）`)
}
