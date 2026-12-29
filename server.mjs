import { customerEndpoint, customerLimit, customerResponse, orderOwner } from './server/customers.mjs'
import { localStore } from './server/local-store.mjs'
import { checkRequest } from './server/catalog.mjs'
import { createServer } from 'node:http'
import { Buffer } from 'node:buffer'
import { mkdir, mkdtemp, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { parseOrder, check, MiB } from './server/order.mjs'

const root = import.meta.dirname
const maxBody = 60 * MiB
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.wasm': 'application/wasm',
  '.mp4': 'video/mp4',
}

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(data))
}

async function readBody(req, limit = maxBody) {
  check(
    !req.headers.origin ||
      req.headers.origin === `http://${req.headers.host}` ||
      req.headers.origin === `https://${req.headers.host}`,
    'Invalid origin.',
    403,
  )
  check(/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']), 'Send JSON.', 415)
  check(Number(req.headers['content-length'] || 0) <= limit, 'Request too large.', 413)
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    check(size <= limit, 'Request too large.', 413)
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    check(false, 'Invalid JSON.')
  }
}

async function saveOrder(directory, { order, attachments }) {
  await mkdir(directory, { recursive: true, mode: 0o700 })
  const finalDir = join(directory, order.id)
  const staging = await mkdtemp(join(directory, '.incoming-'))
  try {
    for (const [name, data] of Object.entries(attachments)) {
      await writeFile(join(staging, name), data, { mode: 0o600 })
    }
    await writeFile(join(staging, 'order.json'), JSON.stringify(order, null, 2), { mode: 0o600 })
    // Publish the whole order at once. A retry, including a concurrent one, cannot overwrite it.
    try {
      await rename(staging, finalDir)
    } catch (error) {
      if (!['EEXIST', 'ENOTEMPTY', 'EPERM', 'EACCES'].includes(error.code)) throw error
      const existing = JSON.parse(await readFile(join(finalDir, 'order.json'), 'utf8'))
      check(
        existing.fingerprint === order.fingerprint,
        'This request ID was used for a different order.',
        409,
      )
      return { id: existing.id, createdAt: existing.createdAt }
    }
    return { id: order.id, createdAt: order.createdAt }
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}

function within(parent, path) {
  const rel = relative(parent, path)
  return !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep)
}

async function serveStatic(req, res, path, dist) {
  const file = !extname(path) ? 'index.html' : path.slice(1)
  const target = await realpath(join(dist, file)).catch(() => null)
  check(target && within(dist, target), 'Not found.', 404)
  const info = await stat(target)
  check(info.isFile(), 'Not found.', 404)
  res.writeHead(200, {
    'Content-Type': types[extname(target).toLowerCase()] || 'application/octet-stream',
    'Content-Length': info.size,
    'Cache-Control': 'no-cache',
  })
  if (req.method === 'HEAD') return res.end()
  await pipeline(createReadStream(target), res)
}

export async function createOrderServer({
  dev = false,
  ownerHash = process.env.OWNER_KEY_HASH,
  ordersDir = process.env.ORDERS_DIR || join(root, 'orders'),
  distDir = join(root, 'dist'),
} = {}) {
  const orders = resolve(ordersDir)
  const dist = resolve(distDir)
  const catalog = localStore(orders, ownerHash)
  if (within(dist, orders) || within(join(root, 'public'), orders) || within(orders, root)) {
    throw new Error('ORDERS_DIR must be private and separate from the site files.')
  }
  const privatePath = '/' + relative(root, orders).split(sep).join('/').toLowerCase()
  let vite
  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    try {
      let path
      try {
        path = decodeURIComponent(req.url.split('?')[0])
      } catch {
        check(false, 'Invalid URL.')
      }
      check(
        path.startsWith('/') && !/[\\\0]/.test(path) && !path.split('/').some((p) => p === '.' || p === '..'),
        'Invalid URL.',
      )
      const auth = { cookie: req.headers.cookie, secure: false }
      if (path.startsWith('/api/customer/')) {
        const endpoint = customerEndpoint(
          path,
          req.method,
          req.headers.origin,
          'http://' + req.headers.host,
          req.headers['content-type'],
        )
        const body = endpoint.post ? await readBody(req, customerLimit) : undefined
        const read = (id, name) =>
          readFile(join(orders, id, name)).catch((error) => {
            if (error.code !== 'ENOENT') throw error
          })
        const answer = await customerResponse(catalog.customer, { ...endpoint, ...auth, body }, read)
        if (answer.setCookie) res.setHeader('Set-Cookie', answer.setCookie)
        if (answer.data) {
          res.writeHead(200, answer.headers)
          return res.end(answer.data)
        }
        return json(res, 200, answer.result)
      }
      if (path === '/api/catalog' || path === '/api/admin' || path.startsWith('/api/admin/')) {
        checkRequest(
          path,
          req.method,
          req.headers.origin,
          'http://' + req.headers.host,
          req.headers['content-type'],
        )
        const body = req.method === 'POST' ? await readBody(req, 512 * 1024) : undefined
        const { result, setCookie } = await catalog.handle({
          path,
          body,
          cookie: req.headers.cookie,
          secure: false,
        })
        if (setCookie) res.setHeader('Set-Cookie', setCookie)
        return json(res, 200, result)
      }
      if (path === '/api/orders') {
        check(req.method === 'POST', 'Use POST to submit an order.', 405)
        const input = await readBody(req)
        const owner = await orderOwner(catalog.customer, auth, input)
        const parsed = parseOrder(input, await catalog.readForOrder(), owner.id)
        const result = await saveOrder(orders, parsed)
        await owner.record(parsed.order, result.createdAt)
        return json(res, 201, result)
      }
      const lower = path.toLowerCase()
      check(
        !lower.startsWith('/api/') && !lower.startsWith(privatePath + '/') && !lower.startsWith('/orders/'),
        'Not found.',
        404,
      )
      check(['GET', 'HEAD'].includes(req.method), 'Method not allowed.', 405)
      if (vite) return vite.middlewares(req, res, () => json(res, 404, { error: 'Not found.' }))
      await serveStatic(req, res, path, dist)
    } catch (error) {
      if (res.headersSent || res.destroyed) return res.destroy()
      if (!error.status) console.error('Request failed:', error.code || error.name)
      json(res, error.status || 500, {
        error: error.status ? error.message : 'Could not complete the request.',
        ...(error.status && error.code ? { code: error.code } : {}),
      })
    }
  })
  if (dev) {
    const { createServer: viteServer } = await import('vite')
    const hidden = orders.split(sep).join('/') + '/**'
    vite = await viteServer({
      root,
      server: {
        middlewareMode: true,
        hmr: { server },
        fs: {
          deny: [
            '.env',
            '.env.*',
            '*.{crt,pem}',
            '**/.dev.vars*',
            '**/.wrangler/**',
            '**/.git/**',
            '**/orders/**',
            '**/tmp/**',
            hidden,
          ],
        },
        watch: { ignored: [hidden, '**/.wrangler/**', '**/licenses/**', '**/tmp/**', '**/screens/**'] },
      },
    })
    server.on('close', () => vite.close())
  }
  return server
}

if (import.meta.main) {
  const host = process.env.HOST || '127.0.0.1'
  const server = await createOrderServer({ dev: process.argv.includes('--dev') })
  server.listen(Number(process.env.PORT || 4173), host, () => {
    console.log(`Untea’d Studio · http://${host}:${server.address().port}/`)
  })
}
