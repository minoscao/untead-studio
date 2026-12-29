import { execFile } from 'node:child_process'
import { createOrderServer } from './server.mjs'
import { access } from 'node:fs/promises'

const host = '127.0.0.1'
const port = 4173
const url = 'http://127.0.0.1:4173/'
await access(new URL('./dist/index.html', import.meta.url))
const server = await createOrderServer()
function open() {
  console.log(url)
  if (process.platform === 'win32' && !process.argv.includes('--no-open')) {
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-WindowStyle',
        'Hidden',
        '-Command',
        "Start-Process -FilePath 'http://127.0.0.1:4173/'",
      ],
      { windowsHide: true },
      (err) => {
        if (err) console.log('Open the address above in your browser.')
      },
    )
  }
}
server.once('error', async (err) => {
  if (err.code === 'EADDRINUSE') {
    const page = await fetch(url, { signal: AbortSignal.timeout(2500) })
      .then((r) => r.text())
      .catch(() => '')
    if (page.includes('Custom tea capsules</title>')) {
      open()
      return
    }
  }
  console.error('Unable to start the local site.', err.message)
  process.exitCode = 1
})
server.listen(port, host, () => {
  console.log('Untea’d Studio | Leave this window open while using the site. Press Ctrl+C to stop.')
  open()
})
