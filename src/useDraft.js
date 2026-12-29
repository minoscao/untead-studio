import { useEffect, useRef } from 'react'
import { deleteDraft, saveDraft } from './storage'

// A short delay coalesces slider input. Pointer movement is local to the canvas
// and does not create a draft or undo entry until the gesture is complete.
const writeDelay = 60
export function useDraft(design, notify, l, owner) {
  const saved = useRef({ design, owner, updatedAt: design.updatedAt }),
    pending = useRef(),
    timer = useRef()
  const latest = useRef(design)
  async function flush(explicit = false) {
    clearTimeout(timer.current)
    const current = latest.current
    if (!explicit && saved.current.design === current && saved.current.owner === owner && !pending.current)
      return true
    try {
      if (owner && pending.current && !pending.current.owner) await pending.current.write
      if (pending.current?.design !== current || pending.current.owner !== owner)
        pending.current = { design: current, owner, write: saveDraft(current, owner) }
      const task = pending.current
      const draft = await task.write
      if (pending.current === task) {
        const previous = saved.current
        saved.current = { design: current, owner, updatedAt: draft.updatedAt }
        pending.current = null
        // Only move the active draft after a successful write in the customer's own store.
        if (owner && !previous.owner && previous.updatedAt)
          await deleteDraft(current.id, undefined, previous.updatedAt)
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
    if (design !== saved.current.design || owner !== saved.current.owner || pending.current)
      timer.current = setTimeout(flush, writeDelay)
    return () => clearTimeout(timer.current)
  }, [design, owner])
  useEffect(() => {
    const leave = () => flush()
    window.addEventListener('pagehide', leave)
    return () => {
      window.removeEventListener('pagehide', leave)
      leave()
    }
  }, [owner])
  return flush
}
