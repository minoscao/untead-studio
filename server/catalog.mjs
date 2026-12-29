import { productIds, flavours, colours, validQty } from '../src/data.js'
import { access } from './access.mjs'

const actions = new Set(
  ['login', 'logout', 'invite', 'revoke', 'accept', 'save'].map((name) => '/api/admin/' + name),
)
const initial = () => ({ revision: 0, prices: {}, stock: {}, costs: {} })
const number = (value, min = 0, max = 100000000) => Number.isInteger(value) && value >= min && value <= max
function ensure(ok, message = '参数格式不正确。', status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status })
}
const object = (v) => v && typeof v === 'object' && !Array.isArray(v)

function validateKey(field, key) {
  const parts = key.split('.')
  if (field === 'prices') {
    ensure(
      parts.length === 4 && productIds.includes(parts.shift()) && ['300', '400'].includes(parts.shift()),
      '包装或纸张无效。',
    )
  }
  ensure(Object.hasOwn(flavours, parts[0]), '无效的茶味。')
  if (field === 'costs') ensure(parts.length === 1)
  else ensure(parts.length === 2 && Object.hasOwn(colours, parts[1]), '无效的胶囊颜色。')
}

function validateValue(field, value) {
  if (value === null) return
  if (field === 'prices') {
    ensure(Array.isArray(value) && value.length <= 20, '每个 SKU 最多可设 20 个阶梯。')
    let last = 0
    for (const row of value) {
      ensure(
        Array.isArray(row) && row.length === 2 && validQty(row[0]) && row[0] > last && number(row[1], 1),
        '请检查起订量、档位顺序和单价。',
      )
      last = row[0]
    }
  } else if (field === 'stock') ensure(number(value, 0, 1e9), '库存必须为非负整数。')
  else ensure(number(value), '请检查成本金额。')
}

function update(current, body) {
  ensure(body.revision === current.revision, '数据已被其他人修改，请重新加载后核对。', 409)
  const changes = Object.keys(body).filter((key) => key !== 'revision')
  ensure(changes.length)
  const next = { ...current, revision: current.revision + 1 }
  for (const field of changes) {
    ensure(
      ['prices', 'stock', 'costs'].includes(field) && object(body[field]) && Object.keys(body[field]).length,
    )
    const table = { ...current[field] }
    for (const [key, value] of Object.entries(body[field])) {
      validateKey(field, key)
      validateValue(field, value)
      if (value === null || (field === 'prices' && value.length === 0)) delete table[key]
      else table[key] = value
    }
    next[field] = table
  }
  return next
}

// Project the catalogue onto the information customers need. Keep exact inventory and costs private.
export function publicCatalog(data = initial()) {
  const availability = Object.fromEntries(
    Object.entries(data.stock).map(([key, count]) => [key, count > 0 ? 'available' : 'empty']),
  )
  return { prices: data.prices, availability }
}

export function checkRequest(path, method, origin, host, type) {
  const read = path === '/api/catalog' || path === '/api/admin'
  ensure(read || actions.has(path), 'Not found.', 404)
  ensure(read ? method === 'GET' : method === 'POST', 'Method not allowed.', 405)
  if (!read) {
    ensure(origin === host, 'Invalid origin.', 403)
    ensure(/^application\/json(?:\s*;|$)/i.test(type), 'Send JSON.', 415)
  }
}

// The caller serializes changes and commits the state and revision together.
export async function control(store, request) {
  const { path, body } = request
  if (path === '/api/catalog') return { result: publicCatalog(await store.get('catalog')) }
  ensure(path === '/api/admin' || actions.has(path), 'Not found.', 404)
  if (path !== '/api/admin') ensure(object(body))
  const auth = (await store.get('auth')) || {}
  const { setCookie, changed, ...account } = access(auth, request)
  if (changed) await store.put('auth', auth)
  if (!account.user) return { result: account, setCookie }
  let catalog = (await store.get('catalog')) || initial()
  if (path === '/api/admin/save') {
    catalog = update(catalog, body)
    await store.put('catalog', catalog)
  }
  return { result: { ...account, ...catalog }, setCookie }
}
