import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react'

const Customer = createContext(null)
export const useCustomer = () => useContext(Customer)
const base = '/api/customer'
export const orderAsset = (id, filename) =>
  base + '/orders/' + encodeURIComponent(id) + '/files/' + encodeURIComponent(filename)

export async function customerRequest(path, body) {
  const res = await fetch(base + path, {
    credentials: 'same-origin',
    cache: 'no-store',
    signal: AbortSignal.timeout(30000),
    ...(body !== undefined && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  })
  const data = await res.json().catch(() => null)
  if (!res.ok || !data)
    throw Object.assign(new Error(data?.error || 'Unable to load your account.'), {
      status: res.status,
      code: data?.code,
    })
  return data
}

export function CustomerProvider({ children }) {
  const [account, update] = useState({ user: null, loading: true, error: '' })
  const version = useRef(0)
  const updates = useRef()
  const setUser = useCallback((user) => {
    version.current++
    update({ user, loading: false, error: '' })
    updates.current?.postMessage('refresh')
  }, [])
  const refresh = useCallback(async () => {
    const current = ++version.current
    try {
      const { user } = await customerRequest('/session')
      if (version.current === current)
        update((prev) =>
          prev.user?.id === user?.id && !prev.error && !prev.loading
            ? prev
            : { user, loading: false, error: '' },
        )
      return user
    } catch {
      if (version.current === current) update((prev) => ({ ...prev, loading: false, error: 'offline' }))
    }
  }, [])
  useEffect(() => {
    refresh()
    if ('BroadcastChannel' in window) {
      updates.current = new BroadcastChannel('untead-customer')
      updates.current.onmessage = refresh
    }
    function visible() {
      if (!document.hidden) refresh()
    }
    function restored(e) {
      if (e.persisted) refresh()
    }
    window.addEventListener('pageshow', restored)
    window.addEventListener('focus', visible)
    document.addEventListener('visibilitychange', visible)
    return () => {
      version.current++
      updates.current?.close()
      updates.current = null
      window.removeEventListener('pageshow', restored)
      window.removeEventListener('focus', visible)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [refresh])
  return <Customer.Provider value={{ ...account, refresh, setUser }}>{children}</Customer.Provider>
}
