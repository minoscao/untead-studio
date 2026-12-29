import { DurableObject } from 'cloudflare:workers'
import {
  accountOperation,
  customerEndpoint,
  customerLimit,
  customerResponse,
  orderOwner,
} from './server/customers.mjs'
import { control, checkRequest } from './server/catalog.mjs'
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

// A single durable catalogue serializes concurrent edits, including token redemption.
export class Catalog extends DurableObject {
  async readForOrder() {
    const { prices, stock } = (await this.ctx.storage.get('catalog')) || {}
    return { prices, stock }
  }
  async handle(request) {
    return this.ctx.blockConcurrencyWhile(async () => {
      try {
        return await control(this.ctx.storage, { ...request, ownerHash: this.env.OWNER_KEY_HASH })
      } catch (error) {
        if (error.status >= 400 && error.status < 500)
          return { status: error.status, result: { error: error.message } }
        throw error
      }
    })
  }
}

// Route only by the account cookie or the normalized email used at sign-in.
// Keep membership, session and order index data out of the operator catalogue.
export class Customer extends DurableObject {
  async handle(op) {
    return this.ctx.blockConcurrencyWhile(async () => {
      try {
        return await accountOperation(this.ctx.storage, op)
      } catch (error) {
        if (error.status >= 400 && error.status < 500)
          return { failure: { status: error.status, code: error.code, message: error.message } }
        throw error
      }
    })
  }
}

function json(status, body, cookie) {
  return Response.json(body, {
    status,
    headers: {
      ...(cookie ? { 'Set-Cookie': cookie } : {}),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    try {
      const path = url.pathname
      if (/^\/(admin|account)\/?$/.test(path)) {
        check(request.method === 'GET' || request.method === 'HEAD', 'Method not allowed.', 405)
        const asset = await env.ASSETS.fetch(new URL('/', url))
        const response = new Response(request.method === 'HEAD' ? null : asset.body, asset)
        response.headers.set(
          'Content-Security-Policy',
          "frame-ancestors 'none'; base-uri 'self'; default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:" +
            (path.startsWith('/account')
              ? " blob:; worker-src 'self' blob:; font-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval'"
              : ''),
        )
        response.headers.set('Referrer-Policy', 'no-referrer')
        response.headers.set('X-Robots-Tag', 'noindex')
        response.headers.set('Cache-Control', 'no-store')
        return response
      }
      const auth = { cookie: request.headers.get('cookie'), secure: url.protocol === 'https:' }
      const getAccount = (key) => {
        const account = env.CUSTOMERS.getByName(key)
        return (operation) => account.handle(operation)
      }
      if (path.startsWith('/api/customer/')) {
        const { method, headers } = request
        const endpoint = customerEndpoint(
          path,
          method,
          headers.get('origin'),
          url.origin,
          headers.get('content-type'),
        )
        let body
        if (endpoint.post) {
          const { success } = await env.CUSTOMER_LIMITER.limit({
            key: headers.get('cf-connecting-ip') || 'local',
          })
          check(success, 'Try again in a minute.', 429)
          const size = headers.get('content-length')
          check(size !== null && Number(size) <= customerLimit, 'Request too large.', 413)
          body = await request.json().catch(() => null)
          check(body && typeof body === 'object' && !Array.isArray(body), 'Invalid JSON.')
        }
        const read = (id, file) => env.ORDERS.get(id + '/' + file, 'arrayBuffer')
        const reply = await customerResponse(getAccount, { ...endpoint, ...auth, body }, read)
        if (reply.data) return new Response(reply.data, { headers: reply.headers })
        return json(200, reply.result, reply.setCookie)
      }
      const catalog = env.CATALOG.getByName('studio')
      if (path !== '/api/orders') {
        const { method, headers } = request
        checkRequest(path, method, headers.get('origin'), url.origin, headers.get('content-type'))
        let body
        if (method === 'POST') {
          const { success } = await env.ADMIN_LIMITER.limit({
            key: headers.get('cf-connecting-ip') || 'local',
          })
          check(success, '操作过于频繁，请稍后重试。', 429)
          const size = headers.get('content-length')
          check(size !== null && Number(size) <= 512 * 1024, '请求过大。', 413)
          body = await request.json().catch(() => null)
        }
        const { result, status, setCookie } = await catalog.handle({
          path,
          body,
          cookie: headers.get('cookie'),
          secure: url.protocol === 'https:',
        })
        return json(status || 200, result, setCookie)
      }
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
      const owner = await orderOwner(getAccount, auth, input)
      const { order, attachments } = parseOrder(input, await catalog.readForOrder(), owner.id)
      const submission = env.SUBMISSIONS.getByName(order.id)
      const createdAt = await submission.save(order, attachments)
      check(createdAt, 'This request ID was used for a different order.', 409)
      await owner.record(order, createdAt)
      return json(201, { id: order.id, createdAt })
    } catch (error) {
      if (error.status >= 400 && error.status < 500)
        return json(error.status, { error: error.message, code: error.code })
      return json(503, { error: 'Could not confirm your request. Try again shortly.' })
    }
  },
}
