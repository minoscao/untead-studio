import { useCustomer } from './customer/session'
import { useState, useEffect, useRef } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowCounterClockwise,
  ArrowClockwise,
  FloppyDisk,
  Eye,
  Package,
  TextT,
  UploadSimple,
  Shapes,
  PaintBucket,
  SquaresFour,
  CaretDown,
  Globe,
  Stack,
} from '@phosphor-icons/react'
import { products, flavours, price, fmt, panelSize, reformat, hasArtwork, losesFaces } from './data'
import { useCatalog } from './PublicCatalog'
import { IconButton, Logo, Modal } from './ui'
import { useDocument, patchLayer, patchFace } from './useDocument'
import { useDraft } from './useDraft'
import Workspace from './Workspace'
import Preview from './Preview'
import Panels from './Panels'
import Checkout from './Checkout'
import './studio.css'
export default function Studio({ initial, initialTab, prefill, close, l, cn, toggle }) {
  const { user } = useCustomer()
  const { design: d, commit, undo: step, canUndo, canRedo } = useDocument(initial)
  const [face, flip] = useState(0)
  const i = Math.min(face, d.faces.length - 1),
    f = d.faces[i]
  const [tab, setTab] = useState(initialTab),
    [active, pick] = useState(initialTab === 'text' ? f.layers[0]?.id : null)
  const sel = f.layers.find((a) => a.id === active)
  const [modal, open] = useState('')
  const [busy, markBusy] = useState(false)
  const [message, hint] = useState('')
  const toastTimer = useRef(),
    panel = useRef()
  const est = price(d, useCatalog(), l)
  const tools = {
    product: [Package, l('Product', '产品')],
    templates: [SquaresFour, l('Templates', '模板')],
    text: [TextT, l('Text', '文字')],
    uploads: [UploadSimple, l('Uploads', '上传')],
    graphics: [Shapes, l('Graphics', '图形')],
    background: [PaintBucket, l('Background', '背景')],
    layers: [Stack, l('Layers', '图层')],
  }
  function toast(text) {
    clearTimeout(toastTimer.current)
    hint(text)
    toastTimer.current = setTimeout(() => hint(''), 2800)
  }
  const flush = useDraft(d, toast, l, user?.id)
  useEffect(() => () => clearTimeout(toastTimer.current), [])
  useEffect(() => {
    panel.current?.scrollTo(0, 0)
  }, [tab])
  function patch(changes, merge = false) {
    const key = merge ? [i, ...Object.keys(changes)].join('/') : null
    commit({ faces: patchFace(d, i, changes) }, key)
  }
  function update(changes, merge = true) {
    const key = merge ? [i, sel.id, ...Object.keys(changes)].join('/') : null
    commit({ faces: patchLayer(d, i, sel.id, changes) }, key)
  }
  function add(layer, changes = {}) {
    const layers = f.layers.concat(layer)
    commit({ ...changes, faces: patchFace(d, i, { layers }) })
    pick(layers.at(-1).id)
  }
  function duplicate() {
    const [w, h] = panelSize(d.product, i)
    add({ ...sel, id: crypto.randomUUID(), x: Math.min(w - 1, sel.x + 4), y: Math.min(h - 1, sel.y + 4) })
  }
  function remove() {
    patch({ layers: f.layers.filter((a) => a !== sel) })
    pick(null)
  }
  function chooseProduct(id, confirmed = false) {
    if (id === d.product) return
    if (!confirmed && losesFaces(d, id)) {
      open({ product: id })
      return
    }
    open('')
    commit(reformat(d, id))
    switchFace(0)
    toast(l('Format changed. Check the layout on each side.', '已切换包装，请检查各面排版。'))
  }
  function select(a) {
    pick(a?.id)
    if (a) setTab({ text: 'text', shape: 'graphics', image: 'uploads' }[a.type])
  }
  function switchTab(t) {
    if (busy) return
    panel.current?.scrollTo(0, 0)
    setTab(t)
    const type = { text: 'text', graphics: 'shape', uploads: 'image' }[t]
    pick(f.layers.find((a) => a.type === type)?.id)
  }
  function switchFace(n) {
    flip(n)
    pick(null)
    if (tab === 'text') pick(d.faces[n]?.layers.find((a) => a.type === 'text')?.id)
  }
  function undo(forward = false) {
    step(forward)
  }
  const focus = () => {
    const el = panel.current?.querySelector('textarea')
    el?.focus()
    el?.select()
  }
  const preview = () => {
    if (!Object.hasOwn(flavours, d.flavour)) {
      switchTab('product')
      toast(l('Select a current tea flavour first.', '请先重新选择当前茶味。'))
      return
    }
    if (!est) {
      switchTab('product')
      toast(l('Check the quantity first.', '请先检查数量。'))
      setTimeout(() => panel.current?.querySelector('input[type=number]')?.focus(), 50)
      return
    }
    if (!hasArtwork(d)) {
      toast(l('Add artwork or choose a template first.', '请先添加设计内容或选择模板。'))
      return
    }
    open('preview')
  }
  useEffect(() => {
    const key = (e) => {
      if (modal || busy || e.target.closest?.('dialog')) return
      const edit = ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)
      const cmd = e.ctrlKey || e.metaKey
      if (cmd && e.key.toLowerCase() === 's') {
        e.preventDefault()
        flush(true)
        return
      }
      if (edit) return
      if (cmd && ['z', 'y'].includes(e.key.toLowerCase())) {
        e.preventDefault()
        undo(e.shiftKey || e.key.toLowerCase() === 'y')
      }
      if (e.key === 'Escape') pick(null)
      if (!sel) return
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        remove()
      }
      if (cmd && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        duplicate()
      }
      const offset = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowRight: [1, 0], ArrowLeft: [-1, 0] }[e.key]
      if (offset) {
        e.preventDefault()
        const [w, h] = panelSize(d.product, i),
          step = e.shiftKey ? 2 : 0.3
        update({
          x: Math.min(w, Math.max(0, sel.x + offset[0] * step)),
          y: Math.min(h, Math.max(0, sel.y + offset[1] * step)),
        })
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const s = {
    d,
    l,
    i,
    f,
    tab,
    sel,
    commit,
    patch,
    update,
    add,
    remove,
    duplicate,
    select,
    chooseProduct,
    switchFace,
    switchTab,
    toast,
    busy,
    markBusy,
  }
  const home = async () => {
    if (busy) return
    if (await flush()) close()
    else open('unsaved')
  }
  return (
    <div className="studio">
      <div className="studio-header">
        <IconButton label={l('Back to home', '返回首页')} action={home}>
          <ArrowLeft />
        </IconButton>
        <Logo action={home} />
        <button className="product-shortcut" onClick={() => switchTab('product')}>
          {l(...products[d.product].title)}
          <CaretDown size={14} />
        </button>
        <div className="studio-history">
          <IconButton label={l('Undo', '撤销')} disabled={!canUndo || busy} action={() => undo()}>
            <ArrowCounterClockwise />
          </IconButton>
          <IconButton label={l('Redo', '重做')} disabled={!canRedo || busy} action={() => undo(true)}>
            <ArrowClockwise />
          </IconButton>
        </div>
        <button
          className="studio-save"
          disabled={busy}
          aria-label={l('Save design', '保存设计')}
          onClick={() => flush(true)}
        >
          <FloppyDisk size={20} />
          <span>{l('Save', '保存')}</span>
        </button>
        <div className="spacer" />
        <button className="studio-lang" onClick={toggle}>
          <Globe size={18} />
          {cn ? 'EN' : '中文'}
        </button>
        <button className="estimate" onClick={() => switchTab('product')}>
          <small>
            {l('Estimate', '预估总价')} · {fmt(+d.quantity)}{' '}
            {d.product === 'gift' ? l('boxes', '盒') : l('strips', '条')}
          </small>
          <b>{est?.total || '—'}</b>
        </button>
        <button disabled={busy} className="btn primary" onClick={preview}>
          <Eye size={20} />
          {l('Preview', '预览')}
          <ArrowRight />
        </button>
      </div>
      <div className="editor">
        <nav className="tools">
          {Object.entries(tools).map(([id, [Icon, label]]) => (
            <button
              key={id}
              disabled={busy}
              aria-label={label}
              aria-pressed={tab === id}
              onClick={() => switchTab(id)}
            >
              <Icon size={24} weight={tab === id ? 'fill' : 'regular'} />
              {label}
            </button>
          ))}
        </nav>
        <aside className="tool-panel" ref={panel}>
          <h3>{tools[tab][1]}</h3>
          {tab === 'product' && d.reorderOf && (
            <p className="reorder-note">
              <strong>
                {l('Reorder', '再次下单')} · {d.reorderOf}
              </strong>
              {l(
                'Edit this copy and check current prices before submitting.',
                '这是设计副本，提交前请核对当前报价。',
              )}
            </p>
          )}
          <Panels s={s} />
          {tab === 'layers' && !f.layers.length && (
            <p>{l('Add text, graphics or artwork to this side.', '本面可添加文字、图形或图片。')}</p>
          )}
        </aside>
        <Workspace {...{ d, i, l, sel, select, switchFace, switchTab, busy, focus, commit }} />
      </div>
      {message && (
        <div role="status" className="toast">
          {message}
        </div>
      )}
      {(modal?.product || modal === 'unsaved') && (
        <Modal
          title={
            modal.product
              ? l('Switch format?', '切换包装？')
              : l('Leave without saving?', '放弃未保存的修改？')
          }
          close={() => open('')}
        >
          <p>
            {modal.product
              ? l(
                  'This format has two sides. Switching will remove the artwork from both inside panels.',
                  '新款式只有两个设计面，切换后将移除内左和内右的设计。',
                )
              : l(
                  'Your browser could not save this draft. Leaving will discard your latest edits.',
                  '当前浏览器无法保存草稿，离开将丢失本次尚未保存的修改。',
                )}
          </p>
          <div className="choice confirm-choice">
            <button onClick={() => open('')}>{l('Cancel', '取消')}</button>
            <button
              className="danger"
              onClick={() => (modal.product ? chooseProduct(modal.product, true) : close())}
            >
              {modal.product ? l('Switch format', '切换包装') : l('Leave without saving', '放弃修改并退出')}
            </button>
          </div>
        </Modal>
      )}
      {modal === 'preview' && <Preview {...{ d, l, close: () => open(''), order: () => open('checkout') }} />}
      {modal === 'checkout' && (
        <Checkout {...{ d, l, prefill, close: () => open('preview'), finish: close }} />
      )}
    </div>
  )
}
