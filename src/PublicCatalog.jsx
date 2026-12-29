import { createContext, useContext, useEffect, useState } from 'react'
import { colours, flavours } from './data'
import { stockKey } from './commerce'

const Catalog = createContext({})
export const useCatalog = () => useContext(Catalog)
export const standard = { paper: 300, flavour: 'jasmine', colour: 'white' }

export function PublicCatalog({ children }) {
  const [catalog, setCatalog] = useState({})
  useEffect(() => {
    let request, signature
    async function refresh() {
      if (document.hidden) return
      request?.abort()
      const current = new AbortController()
      request = current
      let next = {}
      try {
        const response = await fetch('/api/catalog', {
          signal: current.signal,
          cache: 'no-store',
          credentials: 'omit',
        })
        if (response.ok && response.headers.get('content-type')?.includes('application/json'))
          next = await response.json()
      } catch {
        /* Keep the editor usable without displaying an unverified price. */
      }
      if (current.signal.aborted) return
      const value = JSON.stringify(next)
      if (signature !== value) {
        signature = value
        setCatalog(next)
      }
    }
    refresh()
    const timer = setInterval(refresh, 30000)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    window.addEventListener('catalog-refresh', refresh)
    return () => {
      request?.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('catalog-refresh', refresh)
    }
  }, [])
  return <Catalog.Provider value={catalog}>{children}</Catalog.Provider>
}

export function VariantFields({ d, commit, l, paper = false }) {
  const field = (id, title, values) => (
    <label>
      <span>{title}</span>
      <select
        value={d[id]}
        onChange={(e) => commit({ [id]: id === 'paper' ? Number(e.target.value) : e.target.value })}
      >
        {Object.entries(values).map(([key, name]) => (
          <option key={key} value={key}>
            {l(...name)}
          </option>
        ))}
      </select>
    </label>
  )
  return (
    <div className="variant-fields">
      {field('flavour', l('Tea flavour', '茶味'), flavours)}
      {field('colour', l('Capsule colour', '胶囊颜色'), colours)}
      {paper &&
        field('paper', l('Card stock', '纸张'), { 300: ['300 gsm', '300 克'], 400: ['400 gsm', '400 克'] })}
    </div>
  )
}

export function Availability({ d, l }) {
  const catalog = useCatalog()
  const level = catalog.availability?.[stockKey(d)]
  return (
    <span className="availability" data-level={level || 'unknown'}>
      {level === 'available'
        ? l('In stock · Quantity subject to confirmation', '有现货 · 数量以核实为准')
        : level === 'empty'
          ? l('Out of stock · Ask about lead time', '暂时缺货 · 可询问补货时间')
          : l('Stock to be confirmed', '库存待确认')}
    </span>
  )
}
