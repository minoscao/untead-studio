import { useEffect, useRef } from 'react'
import { saveDraft } from './storage'

// A short delay coalesces slider input. Pointer movement is local to the canvas
// and does not create a draft or undo entry until the gesture is complete.
const writeDelay = 60
export function useDraft(design, notify, l) {
  const saved = useRef(design),
    pending = useRef(),
    timer = useRef()
  const latest = useRef(design)
  async function flush(explicit = false) {
    clearTimeout(timer.current)
    const current = latest.current
    if (!explicit && saved.current === current && !pending.current) return true
    try {
      if (pending.current?.design !== current)
        pending.current = { design: current, write: saveDraft(current) }
      const task = pending.current
      await task.write
      if (pending.current === task) {
        saved.current = current
        pending.current = null
      }
      if (explicit) notify(l('Saved to My designs', '已保存至我的设计'))
      return true
    } catch (e) {
      if (pending.current?.design === current) pending.current = null
      notify(l(e.message, '草稿未保存，请检查浏览器存储权限和剩余空间。'))
      return false
    }
  }
  useEffect(() => {
    latest.current = design
    if (design !== saved.current || pending.current) timer.current = setTimeout(flush, writeDelay)
    return () => clearTimeout(timer.current)
  }, [design])
  useEffect(() => {
    const leave = () => flush()
    window.addEventListener('pagehide', leave)
    return () => {
      window.removeEventListener('pagehide', leave)
      leave()
    }
  }, [])
  return flush
}
