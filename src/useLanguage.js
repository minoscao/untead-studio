import { useEffect, useState } from 'react'

export function useLanguage(fallback = 'en') {
  const [cn, setCn] = useState(() => {
    try {
      return (localStorage.getItem('language') ?? fallback) === 'zh'
    } catch {
      return fallback === 'zh'
    }
  })
  useEffect(() => {
    document.documentElement.lang = cn ? 'zh-CN' : 'en-AU'
    try {
      localStorage.setItem('language', cn ? 'zh' : 'en')
    } catch {
      /* Preference is optional in private mode. */
    }
  }, [cn])
  return { cn, setCn, l: (en, zh) => (cn ? zh : en) }
}
