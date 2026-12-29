import { mkdir, readFile, writeFile, rename, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { control } from './catalog.mjs'
import { accountOperation } from './customers.mjs'

// Local-only counterpart to the Worker storage. Never serve these files from the site root.
function files(folder) {
  return {
    async list({ prefix }) {
      const names = (await readdir(folder)).filter(
        (name) => name.startsWith(prefix) && name.endsWith('.json'),
      )
      return new Map(await Promise.all(names.map(async (name) => [name, await this.get(name.slice(0, -5))])))
    },
    async get(name) {
      try {
        return JSON.parse(await readFile(join(folder, name + '.json'), 'utf8'))
      } catch (error) {
        if (error.code !== 'ENOENT') throw error
      }
    },
    async put(name, value) {
      await mkdir(folder, { recursive: true, mode: 0o700 })
      const file = join(folder, name + '.json')
      await writeFile(file + '.tmp', JSON.stringify(value), { mode: 0o600 })
      await rename(file + '.tmp', file)
    },
  }
}

export function localStore(orders, ownerHash) {
  const folder = join(orders, '.settings')
  const store = files(folder)
  let queue = Promise.resolve()
  const accounts = new Map()
  return {
    customer(key) {
      const storage = files(join(folder, 'customers', key))
      return async (request) => {
        const job = (accounts.get(key) || Promise.resolve()).then(() => accountOperation(storage, request))
        const done = job.catch(() => {})
        accounts.set(key, done)
        try {
          return await job
        } finally {
          if (accounts.get(key) === done) accounts.delete(key)
        }
      }
    },
    readForOrder: () => store.get('catalog'),
    handle(request) {
      const result = queue.then(() => control(store, { ...request, ownerHash }))
      queue = result.catch(() => {})
      return result
    },
  }
}
