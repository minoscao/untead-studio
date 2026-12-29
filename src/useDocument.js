import { useRef, useState } from 'react'

// Adjacent keystrokes on the same field are one change. Switching a layer,
// face or property must always start a fresh undo step.
export function useDocument(initial) {
  const [design, set] = useState(initial)
  const { current: h } = useRef({ past: [], future: [], key: null, time: 0 })
  function commit(changes, key = null) {
    if (Object.keys(changes).every((k) => design[k] === changes[k])) return
    const time = Date.now()
    const adjacent = key && key === h.key && time - h.time < 470
    if (!adjacent) h.past = [...h.past.slice(-48), design]
    h.time = time
    h.key = key
    h.future = []
    set({ ...design, ...changes })
  }
  function undo(forward = false) {
    const [from, to] = forward ? [h.future, h.past] : [h.past, h.future]
    if (!from.length) return
    to.push(design)
    h.key = null
    set(from.pop())
  }
  return { design, commit, undo, canUndo: !!h.past.length, canRedo: !!h.future.length }
}

export function patchFace(d, i, change) {
  return d.faces.map((f, j) => (j === i ? { ...f, ...change } : f))
}
export function patchLayer(d, i, id, change) {
  return patchFace(d, i, { layers: d.faces[i].layers.map((a) => (a.id === id ? { ...a, ...change } : a)) })
}
