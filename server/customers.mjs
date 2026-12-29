import { authenticate, customerRoute } from './customer-auth.mjs'

const idPattern = /^UT-[A-F0-9]{16}$/
const accountPath = /^\/api\/customer\/(register|login|logout|password|session|orders)$/
const itemPath =
  /^\/api\/customer\/orders\/(UT-[A-F0-9]{16})(?:\/files\/(preview\.png|artwork-[1-3]\.(?:png|jpg|pdf)))?$/
const indexKey = (id) => 'order.' + id
const requireValue = (condition, status = 404, code = 'not_found', message = 'Order not found.') => {
  if (!condition) throw Object.assign(new Error(message), { status, code })
}
const signedIn = (user) => requireValue(user, 401, 'unauthorized', 'Please sign in again.')
export const customerLimit = 8192

export function customerEndpoint(path, method, origin, host, type) {
  const item = itemPath.exec(path)
  const action = item ? 'order' : accountPath.exec(path)?.[1]
  requireValue(action, 404, 'not_found', 'Page not found.')
  const post = !['session', 'orders', 'order'].includes(action)
  requireValue(method === (post ? 'POST' : 'GET'), 405, 'method', 'Method not allowed.')
  if (post) {
    requireValue(origin === host, 403, 'origin', 'Invalid origin.')
    requireValue(/^application\/json(?:\s*;|$)/i.test(type), 415, 'content_type', 'Send JSON.')
  }
  return { action, post, orderId: item?.[1], file: item?.[2] }
}

// Only small immutable summaries go in the account index. Artwork stays in private storage.
export function summary(order) {
  const { id, status, createdAt, design, reorderOf } = order
  const { product, quantity, paper, colour, flavour, sku, indicativeAUD } = design
  return {
    id,
    status,
    createdAt,
    reorderOf,
    design: { product, quantity, paper, colour, flavour, sku, indicativeAUD },
  }
}

// Called only by the application service, never with a client-supplied operation name.
export async function accountOperation(store, op) {
  if (op.record) {
    await store.put(indexKey(op.record.id), op.record)
    return {}
  }
  const state = (await store.get('identity')) || {}
  const { user, setCookie, changed } = await authenticate(
    state,
    ['orders', 'order'].includes(op.action) ? { ...op, action: 'session' } : op,
  )
  if (changed) await store.put('identity', state)
  if (op.action === 'orders') {
    signedIn(user)
    const rows = await store.list({ prefix: 'order.' })
    const orders = Array.from(rows.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    return { result: { orders } }
  }
  if (op.orderId) {
    signedIn(user)
    requireValue(idPattern.test(op.orderId) && (await store.get(indexKey(op.orderId))))
  }
  return { result: { user }, setCookie }
}

async function identify(getAccount, op) {
  const key = customerRoute(op)
  if (!key) {
    if (op.action === 'session' && !op.orderId) return { result: { user: null } }
    if (op.action === 'logout') {
      const { setCookie } = await authenticate({}, op)
      return { result: { user: null }, setCookie }
    }
    signedIn(null)
  }
  const account = getAccount(key)
  const answer = await account(op)
  if (answer.failure) throw Object.assign(new Error(answer.failure.message), answer.failure)
  return { ...answer, account }
}

// Resolve ownership from the authenticated session. The UI's expected ID only detects
// expired sessions or a different account signing in while the quote form was open.
export async function orderOwner(getAccount, auth, input) {
  const orderId = input?.reorderOf
  if (orderId != null)
    requireValue(
      typeof orderId === 'string' && idPattern.test(orderId),
      400,
      'source',
      'Invalid original order.',
    )
  const {
    result: { user },
    account,
  } = await identify(getAccount, { ...auth, action: 'session', orderId })
  if (input && Object.hasOwn(input, 'customerId') && input.customerId !== (user?.id ?? null)) signedIn(null)
  return {
    id: user?.id,
    record: async (order, createdAt) => {
      if (user) await account({ record: summary({ ...order, createdAt }) })
    },
  }
}

export async function customerResponse(getAccount, op, read) {
  const { result, setCookie } = await identify(getAccount, op)
  if (op.action !== 'order') return { result, setCookie }
  const raw = await read(op.orderId, 'order.json')
  requireValue(raw, 503, 'pending', 'Your artwork is still syncing. Please try again shortly.')
  const record = JSON.parse(new TextDecoder().decode(raw))
  requireValue(record.id === op.orderId && record.customerId === result.user.id)
  if (op.file) {
    const preview = op.file === 'preview.png'
    const original = record.files.find((f) => f.storedAs === op.file)
    requireValue(preview || original)
    const data = await read(op.orderId, op.file)
    requireValue(data, 503, 'pending', 'Your artwork is still syncing. Please try again shortly.')
    return {
      data,
      headers: {
        'Content-Type': preview ? 'image/png' : original.mime,
        'Content-Disposition': (preview ? 'inline' : 'attachment') + '; filename="' + op.file + '"',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'Content-Security-Policy': "default-src 'none'; sandbox",
      },
    }
  }
  const { inventory, ...design } = record.design
  return { result: { order: { ...summary(record), design, contact: record.contact, files: record.files } } }
}
