import { Buffer } from 'node:buffer'
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const derive = promisify(scrypt)
const digest = (value) => createHash('sha256').update(value).digest('hex')
const cookieName = (secure) => (secure ? '__Host-untead_customer' : 'untead_customer')
const lifetime = 14 * 24 * 60 * 60
const maxSessions = 8

function fail(status, code, message) {
  throw Object.assign(new Error(message), { status, code })
}

function emailOf(body) {
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (email.length > 254 || !/^[^\s@\x00-\x1f\x7f]+@[^\s@\x00-\x1f\x7f]+\.[^\s@\x00-\x1f\x7f]+$/.test(email))
    fail(400, 'invalid_email', 'Enter a valid email address.')
  return email
}

function passwordInput(value) {
  if (typeof value !== 'string' || value.length > 256 || !value.isWellFormed()) return false
  const length = [...value].length
  return length >= 12 && length <= 128
}

function readCookie({ cookie, secure }) {
  const prefix = cookieName(secure) + '='
  const parts = (cookie || '')
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.startsWith(prefix))
  if (parts.length !== 1) return null
  return /^([a-f0-9]{64})\.([\w-]{43})$/.exec(parts[0].slice(prefix.length))
}

function sessionCookie(value, secure) {
  return (
    `${cookieName(secure)}=${value}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${value ? lifetime : 0}` +
    (secure ? '; Secure' : '')
  )
}

// The routing key locates one account. It cannot authorize access to any orders.
export function customerRoute(request) {
  if (request.action === 'register' || request.action === 'login') return digest(emailOf(request.body))
  return readCookie(request)?.[1] ?? null
}

async function credential(password, salt = randomBytes(16).toString('hex')) {
  // Store the scheme alongside the verifier so that future upgrades can distinguish old accounts.
  const hash = await derive(password, Buffer.from(salt, 'hex'), 32, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 64 * 1024 * 1024,
  })
  return { scheme: 'scrypt-32768-8-3', salt, hash: hash.toString('hex') }
}

function matches(candidate, stored) {
  return (
    typeof stored === 'string' &&
    /^[a-f0-9]{64}$/.test(stored) &&
    timingSafeEqual(Buffer.from(candidate, 'hex'), Buffer.from(stored, 'hex'))
  )
}

async function verify(password, saved) {
  if (!passwordInput(password)) return false
  // Run the same KDF even for an address which has not registered.
  const candidate = await credential(password, saved?.salt)
  return matches(candidate.hash, saved?.hash) && candidate.scheme === saved?.scheme
}

// One account per store. The caller serializes operations and persists only successful changes.
export async function authenticate(state, { action, body, cookie, secure, now = Date.now() }) {
  const parsed = readCookie({ cookie, secure })
  const sessions = state.sessions || []
  const known = state.user && parsed && parsed[1] === digest(state.user.email)
  const tokenHash = known && digest(parsed[2])
  const current = known && sessions.find((s) => s.expiresAt > now && matches(tokenHash, s.hash))
  if (action === 'session') return { user: current ? { ...state.user } : null }
  if (action === 'logout') {
    if (current) state.sessions = sessions.filter((s) => s !== current)
    return { user: null, setCookie: sessionCookie('', secure), ...(current ? { changed: true } : {}) }
  }

  if (action === 'login') {
    const email = emailOf(body)
    if (!(await verify(body.password, state.credential)) || state.user?.email !== email)
      fail(401, 'invalid_credentials', 'Email or password is incorrect.')
  } else if (action === 'register' || action === 'password') {
    if (action === 'password' && !current) fail(401, 'unauthorized', 'Please sign in again.')
    if (!passwordInput(body?.password))
      fail(400, 'invalid_password', 'Use a password of 12 to 128 characters.')
    if (action === 'register') {
      const email = emailOf(body)
      const name = typeof body.name === 'string' ? body.name.trim() : ''
      if (!name || name.length > 100 || /[\x00-\x1f\x7f]/.test(name))
        fail(400, 'invalid_name', 'Enter your name, up to 100 characters.')
      if (state.user) fail(409, 'email_in_use', 'This email address is already registered.')
      state.credential = await credential(body.password)
      state.user = { id: randomUUID(), name, email }
    } else {
      if (!(await verify(body.currentPassword, state.credential)))
        fail(401, 'invalid_current_password', 'Current password is incorrect.')
      if (body.password === body.currentPassword) fail(400, 'same_password', 'Choose a different password.')
      state.credential = await credential(body.password)
    }
  } else {
    fail(404, 'invalid_action', 'Not found.')
  }

  const token = randomBytes(32).toString('base64url')
  const live = action === 'login' ? sessions.filter((s) => s !== current && s.expiresAt > now) : []
  state.sessions = [...live.slice(1 - maxSessions), { hash: digest(token), expiresAt: now + lifetime * 1000 }]
  return {
    user: { ...state.user },
    setCookie: sessionCookie(digest(state.user.email) + '.' + token, secure),
    changed: true,
  }
}
