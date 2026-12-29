import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const orders = join(root, 'orders')
const [id, mode, ...extra] = process.argv.slice(2)
if (!/^UT-[A-F0-9]{16}$/.test(id) || (mode !== undefined && mode !== '--local') || extra.length) {
  console.error('Usage: node scripts/read-order.mjs UT-0123456789ABCDEF [--local]')
  process.exit(1)
}

function kv(...args) {
  return execFileSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'kv', ...args], {
    cwd: root,
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      CI: '1',
      WRANGLER_LOG: 'log',
      WRANGLER_LOG_PATH: join(staging, 'wrangler.log'),
      WRANGLER_SEND_METRICS: 'false',
    },
  })
}

function namespace() {
  if (mode === '--local') return ['--binding', 'ORDERS', '--local']
  let namespaceId = process.env.ORDERS_NAMESPACE_ID
  if (namespaceId === undefined) {
    // Wrangler 4 prints JSON by default, naming each new namespace <worker>-<lowercase binding>.
    const matches = JSON.parse(kv('namespace', 'list')).filter((ns) => ns.title === 'untead-studio-orders')
    if (matches.length !== 1) throw new Error()
    namespaceId = matches[0].id
  }
  if (!/^[a-f0-9]{32}$/i.test(namespaceId)) throw new Error()
  return ['--namespace-id', namespaceId, '--remote']
}

function readOrder() {
  const options = namespace()
  const get = (name) => kv('key', 'get', id + '/' + name, ...options)
  const record = JSON.parse(get('order.json'))
  const { fingerprint, createdAt, ...order } = record
  if (order.id !== id || order.preview !== 'preview.png' || !createdAt || order.files.length > 3)
    throw new Error()

  // Match parseOrder's fingerprint sequence: metadata, preview, then originals in submission order.
  const hash = createHash('sha256').update(JSON.stringify(order))
  const files = new Map()
  for (const name of [order.preview, ...order.files.map((file) => file.storedAs)]) {
    if (!/^(preview\.png|artwork-[123]\.(jpg|png|pdf))$/.test(name) || files.has(name)) throw new Error()
    const bytes = get(name)
    hash.update(bytes)
    files.set(name, bytes)
  }
  if (hash.digest('hex') !== fingerprint) throw new Error()
  files.set('order.json', JSON.stringify(record, null, 2))
  return files
}

const target = join(orders, id)
if (existsSync(target)) {
  console.error('The order directory already exists. No files were changed.')
  process.exit(1)
}

let staging
try {
  mkdirSync(orders, { recursive: true, mode: 0o700 })
  staging = mkdtempSync(join(orders, '.export-'))
  const files = readOrder()
  rmSync(join(staging, 'wrangler.log'), { force: true })
  for (const [name, data] of files) writeFileSync(join(staging, name), data, { flag: 'wx', mode: 0o600 })
  renameSync(staging, target)
  console.log('Verified and saved the order in orders/' + id + '/')
} catch {
  // A Wrangler error may contain the KV contents. Never print it.
  if (staging) rmSync(staging, { recursive: true, force: true })
  console.error('Order export failed. Check the ID, Wrangler access, ORDERS_NAMESPACE_ID and stored files.')
  process.exitCode = 1
}
