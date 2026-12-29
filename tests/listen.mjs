import { randomInt } from 'node:crypto'
import { once } from 'node:events'

// Some Windows hosts assign ports in the HTTP blocked-port range when listening on 0.
export async function listen(server) {
  for (let attempt = 0; ; attempt++) {
    try {
      server.listen(randomInt(20000, 40000), '127.0.0.1')
      await once(server, 'listening')
      return
    } catch (error) {
      if (error.code !== 'EADDRINUSE' || attempt >= 5) throw error
    }
  }
}
