import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { productIds, validQty, flavours, colours, motifs, hasArtwork } from './src/data.js'
import { imageLayers, orderFacts } from './src/order.js'

const root = import.meta.dirname
const MiB = 1024 * 1024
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

function check(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status })
}

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(data))
}

async function readBody(req) {
  check(
    !req.headers.origin ||
      req.headers.origin === `http://${req.headers.host}` ||
      req.headers.origin === `https://${req.headers.host}`,
    'Invalid origin.',
    403,
  )
  check(/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']), 'Send JSON.', 415)
  check(Number(req.headers['content-length'] || 0) <= maxBody, 'Request exceeds 60 MB.', 413)
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    check(size <= maxBody, 'Request exceeds 60 MB.', 413)
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    check(false, 'Invalid JSON.')
  }
}

function field(value, label, max, required = true) {
  if (value == null && !required) return ''
  check(
    typeof value === 'string' && (!required || value.trim()) && value.length <= max && !value.includes('\0'),
    `Invalid ${label}.`,
  )
  return value.trim()
}

function readContact(contact) {
  check(contact && typeof contact === 'object', 'Contact details are required.')
  const result = {
    name: field(contact.name, 'name', 200),
    email: field(contact.email, 'email address', 254),
    company: field(contact.company, 'company', 250, false),
    postcode: field(contact.postcode, 'postcode', 32),
    date: field(contact.date, 'preferred date', 10, false),
    notes: field(contact.notes, 'notes', 5000, false),
  }
  check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email), 'Invalid email address.')
  const { date } = result
  if (date)
    check(
      /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        Number.isFinite(Date.parse(date)) &&
        new Date(date).toISOString().startsWith(date),
      'Invalid preferred date.',
    )
  return result
}

function decodeFile(data, preview = false) {
  const prefix =
    typeof data === 'string' && /^data:(image\/(?:png|jpe?g)|application\/pdf);base64,/i.exec(data)
  check(prefix, 'Upload a PNG, JPEG or PDF file.')
  const mime = prefix[1].toLowerCase().replace('image/jpg', 'image/jpeg')
  check(!preview || mime === 'image/png', 'A PNG preview is required.')
  const limit = preview ? 5 : 12
  const encoded = data.slice(prefix[0].length)
  check(encoded.length <= Math.ceil((limit * MiB) / 3) * 4, `File exceeds ${limit} MB.`, 413)
  const bytes = Buffer.from(encoded, 'base64')
  check(bytes.length <= limit * MiB, `File exceeds ${limit} MB.`, 413)
  const [ext, signature] = {
    'image/png': ['png', Buffer.from('89504e470d0a1a0a', 'hex')],
    'image/jpeg': ['jpg', Buffer.from('ffd8ff', 'hex')],
    'application/pdf': ['pdf', Buffer.from('%PDF-')],
  }[mime]
  check(
    bytes.length > signature.length &&
      bytes.subarray(0, signature.length).equals(signature) &&
      bytes.toString('base64') === encoded,
    'File content does not match its type.',
  )
  return { ext, bytes, mime }
}

function checkArtwork(design, originals) {
  const layers = imageLayers(design)
  const names = [...new Set(layers.map((layer) => layer.file))]
  for (const files of [design.files, originals]) {
    check(
      Array.isArray(files) &&
        files.length === names.length &&
        names.every((name) => files.some((f) => f?.name === name)),
      'Artwork and design layers do not match. Recheck the uploaded files.',
    )
  }
  for (const { file, page = 1 } of layers) {
    const { pages } = design.files.find((f) => f.name === file)
    const original = originals.find((f) => f.name === file)
    check(
      Number.isInteger(pages) &&
        Number.isInteger(page) &&
        page >= 1 &&
        page <= pages &&
        (original.mime === 'application/pdf' || pages === 1),
      'Check the artwork page selected for this layer.',
    )
  }
}

function parseOrder(input) {
  check(input && typeof input === 'object', 'Expected an order.')
  const { requestId, design, files = [], preview } = input
  check(
    typeof requestId === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(requestId),
    'Invalid request ID.',
  )
  const contact = readContact(input.contact)
  check(productIds.includes(design?.product), 'Choose a packaging format.')
  check(validQty(design.quantity), 'Enter a whole quantity between 1,000 and 1,000,000.')
  check([300, 400].includes(design.paper), 'Choose 300 or 400 gsm card.')
  check(
    typeof design.flavour === 'string' && Object.hasOwn(flavours, design.flavour),
    'Choose a tea flavour.',
  )
  check(
    typeof design.colour === 'string' && Object.hasOwn(colours, design.colour),
    'Choose a capsule colour.',
  )
  const facts = orderFacts(design)
  check(
    Array.isArray(design.faces) &&
      design.faces.length === facts.panels.length &&
      design.faces.every(
        (face) =>
          motifs.includes(face?.motif) &&
          Array.isArray(face.layers) &&
          face.layers.every((layer) =>
            layer?.type === 'text'
              ? typeof layer.text === 'string'
              : layer?.type === 'image' || layer?.type === 'shape',
          ),
      ),
    'Check the design panels for this format.',
  )
  check(hasArtwork(design), 'Add artwork or choose a template first.')
  const expected = input.expectedTotal ?? design.indicativeAUD?.total
  check(
    expected === facts.indicativeAUD.total,
    'The price changed. Reload and review your estimate.',
    409,
  )
  let designJSON
  try {
    designJSON = JSON.stringify(design)
  } catch {
    check(false, 'Invalid design.')
  }
  check(designJSON.length <= MiB, 'Attach artwork separately from the design.', 413)

  check(Array.isArray(files) && files.length <= 3, 'A maximum of three files is allowed.')
  const attachments = { 'preview.png': decodeFile(preview, true).bytes }
  const originals = files.map((file) => {
    field(file?.name, 'file name', 255)
    const name = file.name
    check(!/[\\/:\x00-\x1f]/.test(name) && name !== '.' && name !== '..', 'Invalid file name.')
    const { bytes, ext, mime } = decodeFile(file.data)
    // Only generated paths reach the filesystem. The original name remains a design reference.
    const storedAs = `artwork-${Object.keys(attachments).length}.${ext}`
    attachments[storedAs] = bytes
    return { name, storedAs, mime, size: bytes.length }
  })
  checkArtwork(design, originals)
  const id =
    'UT-' + createHash('sha256').update(requestId.toLowerCase()).digest('hex').slice(0, 16).toUpperCase()
  const order = {
    id,
    requestId,
    status: 'quote_requested',
    contact,
    design: { ...design, ...facts },
    files: originals,
    preview: 'preview.png',
  }
  const hash = createHash('sha256').update(JSON.stringify(order))
  for (const bytes of Object.values(attachments)) hash.update(bytes)
  order.fingerprint = hash.digest('hex')
  order.createdAt = new Date().toISOString()
  return { order, attachments }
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
  ordersDir = process.env.ORDERS_DIR || join(root, 'orders'),
  distDir = join(root, 'dist'),
} = {}) {
  const orders = resolve(ordersDir)
  const dist = resolve(distDir)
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
      if (path === '/api/orders') {
        check(req.method === 'POST', 'Use POST to submit an order.', 405)
        const result = await saveOrder(orders, parseOrder(await readBody(req)))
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
        fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/orders/**', '**/tmp/**', hidden] },
        watch: { ignored: [hidden, '**/licenses/**', '**/tmp/**', '**/screens/**'] },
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
