import { mkdir, readFile, writeFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { control } from './catalog.mjs'

// Local-only counterpart to the Worker storage. Never serve these files from the site root.
export function localStore(orders, ownerHash) {
  const folder = join(orders, '.settings')
  const store = {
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
  let queue = Promise.resolve()
  return {
    readForOrder: () => store.get('catalog'),
    handle(request) {
      const result = queue.then(() => control(store, { ...request, ownerHash }))
      queue = result.catch(() => {})
      return result
    },
  }
}
