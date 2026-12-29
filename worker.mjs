import { DurableObject } from 'cloudflare:workers'
import { parseOrder, check, MiB } from './server/order.mjs'

// Route every retry to the same object. KV by itself cannot detect concurrent writes
// across locations. Save only a fingerprint and receipt here, never the artwork.
export class Submission extends DurableObject {
  async save(order, attachments) {
    return this.ctx.blockConcurrencyWhile(async () => {
      const previous = await this.ctx.storage.get('submission')
      if (previous && previous.fingerprint !== order.fingerprint) return null
      if (previous?.complete) return previous.createdAt

      const receipt = previous ?? { fingerprint: order.fingerprint, createdAt: order.createdAt }
      if (!previous) await this.ctx.storage.put('submission', receipt)
      const prefix = order.id + '/'
      await Promise.all(
        Object.entries(attachments).map(([file, data]) => this.env.ORDERS.put(prefix + file, data)),
      )
      // A manifest is published only once all private attachments have been written.
      order.createdAt = receipt.createdAt
      await this.env.ORDERS.put(prefix + 'order.json', JSON.stringify(order))
      await this.ctx.storage.put('submission', { ...receipt, complete: true })
      return receipt.createdAt
    })
  }
}

function json(status, body) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  })
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    try {
      check(url.pathname === '/api/orders', 'Not found.', 404)
      check(request.method === 'POST', 'Use POST to submit an order.', 405)
      check(request.headers.get('origin') === url.origin, 'Invalid origin.', 403)
      check(/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')), 'Send JSON.', 415)
      const key = request.headers.get('cf-connecting-ip') || 'local'
      const { success } = await env.ORDER_LIMITER.limit({ key })
      check(success, 'Too many requests. Please try again in a minute.', 429)

      // The checkout sends a JSON string with a known byte length. Bound memory before decoding.
      const size = request.headers.get('content-length')
      check(size !== null && /^\d+$/.test(size), 'Content length required.', 411)
      check(Number(size) <= 24 * MiB, 'Request exceeds 24 MB.', 413)
      const input = await request.json().catch(() => null)
      const { order, attachments } = parseOrder(input)
      const submission = env.SUBMISSIONS.getByName(order.id)
      const createdAt = await submission.save(order, attachments)
      check(createdAt, 'This request ID was used for a different order.', 409)
      return json(201, { id: order.id, createdAt })
    } catch (error) {
      if (error.status >= 400 && error.status < 500) return json(error.status, { error: error.message })
      return json(503, { error: 'Could not confirm your request. Try again shortly.' })
    }
  },
}
