import { Buffer } from 'node:buffer'
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'

const hour = 3_600_000
const sessionTTL = 12 * hour
const inviteTTL = 48 * hour
const secret = () => randomBytes(32).toString('base64url')
const digest = (value) => createHash('sha256').update(value).digest('hex')

function fail(status, message) {
  throw Object.assign(new Error(message), { status })
}

function verifier(value) {
  if (typeof value !== 'string' || !/^[\w-]{43}$/.test(value)) return () => false
  const candidate = createHash('sha256').update(value).digest()
  return (hash) =>
    typeof hash === 'string' &&
    /^[0-9a-f]{64}$/i.test(hash) &&
    timingSafeEqual(Buffer.from(hash, 'hex'), candidate)
}

function sessionCookie(header, name) {
  const parts = (header || '')
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(name + '='))
  if (parts.length === 1) return parts[0].slice(name.length + 1)
}

function summary({ id, name, createdAt, expiresAt, keyHash }, now) {
  const status = keyHash ? 'active' : now >= expiresAt ? 'expired' : 'pending'
  return { id, name, createdAt, status, ...(keyHash ? {} : { expiresAt }) }
}

// Call inside the same critical section as the protected edit and persist only successful changes.
// Caller checks origin, method and rate limits. Each stored credential is a digest of a random token.
export function access(state, { path, body, cookie, secure, ownerHash, now = Date.now() }) {
  const members = state.members || []
  const sessions = state.sessions || []
  const cookieName = secure ? '__Host-untead_admin' : 'untead_admin'
  const setCookie = (token) =>
    `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${token ? sessionTTL / 1000 : 0}` +
    (secure ? '; Secure' : '')
  const matchesSession = verifier(sessionCookie(cookie, cookieName))
  const current = sessions.find((s) => matchesSession(s.tokenHash))
  if (path === '/api/admin/logout') {
    if (current) state.sessions = sessions.filter((s) => s !== current)
    return { user: null, setCookie: setCookie(''), ...(current ? { changed: true } : {}) }
  }

  if (typeof ownerHash !== 'string' || !/^[0-9a-f]{64}$/i.test(ownerHash)) fail(401, '后台登录未配置。')
  const owner = { id: 'owner', name: '所有者', keyHash: ownerHash.toLowerCase() }
  const result = {}
  let account

  if (path === '/api/admin/login' || path === '/api/admin/accept') {
    if (path === '/api/admin/login') {
      const matchesKey = verifier(body?.key)
      account = [owner, ...members].find((m) => matchesKey(m.keyHash))
      if (!account) fail(401, '访问密钥无效。')
    } else {
      const matchesInvitation = verifier(body?.token)
      const invite = members.find((m) => m.expiresAt > now && matchesInvitation(m.inviteHash))
      if (!invite) fail(401, '邀请无效或已过期。')
      result.accessKey = secret()
      const { id, name, createdAt } = invite
      account = { id, name, createdAt, keyHash: digest(result.accessKey) }
      state.members = members.map((m) => (m === invite ? account : m))
    }

    const token = secret()
    const live = sessions.filter((s) => s !== current && s.expiresAt > now)
    // Keep at most eight live sessions per member, retiring their oldest session first.
    state.sessions = [
      ...live.filter((s) => s.id !== account.id),
      ...live.filter((s) => s.id === account.id).slice(-7),
      { id: account.id, keyHash: account.keyHash, tokenHash: digest(token), expiresAt: now + sessionTTL },
    ]
    result.setCookie = setCookie(token)
    result.changed = true
  } else {
    if (current && current.expiresAt > now)
      account = [owner, ...members].find(
        (m) => m.id === current.id && m.keyHash && m.keyHash === current.keyHash,
      )
    if (!account) fail(401, '请重新登录。')
  }

  const isOwner = account === owner
  if (path === '/api/admin/invite' || path === '/api/admin/revoke') {
    if (!isOwner) fail(403, '仅所有者可以管理成员。')
    if (path === '/api/admin/invite') {
      const name = typeof body?.name === 'string' ? body.name.trim() : ''
      if (!name || name.length > 64 || /[\x00-\x1f\x7f]/.test(name))
        fail(400, '请输入 1 至 64 个字符的名称。')
      result.inviteToken = secret()
      state.members = [
        ...members,
        {
          id: randomUUID(),
          name,
          createdAt: now,
          expiresAt: now + inviteTTL,
          inviteHash: digest(result.inviteToken),
        },
      ]
    } else {
      const member = members.find((m) => m.id === body?.id)
      if (!member) fail(404, '成员或邀请不存在。')
      state.members = members.filter((m) => m !== member)
      state.sessions = sessions.filter((s) => s.id !== member.id)
    }
    result.changed = true
  }

  result.user = { id: account.id, name: account.name, role: isOwner ? 'owner' : 'editor' }
  if (isOwner) result.members = (state.members || []).map((member) => summary(member, now))
  return result
}
