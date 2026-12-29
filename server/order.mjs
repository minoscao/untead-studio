import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { productIds, validQty, flavours, colours, motifs, hasArtwork } from '../src/data.js'
import { imageLayers, orderFacts } from '../src/order.js'

export const MiB = 1024 * 1024

export function check(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status })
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

export function parseOrder(input, catalog, customerId) {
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
  const facts = orderFacts(design, catalog)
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
  const expected = input.expectedTotal
  check(
    expected === facts.indicativeAUD.totalCents,
    'The price changed. Reload and review your estimate.',
    409,
  )
  let designJSON
  try {
    designJSON = JSON.stringify(design)
  } catch {
    check(false, 'Invalid design.')
  }
  check(Buffer.byteLength(designJSON, 'utf8') <= MiB, 'Attach artwork separately from the design.', 413)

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
    ...(customerId ? { customerId } : {}),
    ...(customerId && input.reorderOf ? { reorderOf: input.reorderOf } : {}),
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
