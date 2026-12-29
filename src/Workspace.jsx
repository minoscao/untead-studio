import { useState, useRef, useEffect, useLayoutEffect } from 'react'
import { Ruler, Minus, Plus, Warning } from '@phosphor-icons/react'
import { IconButton } from './ui'
import { faceLabels, maxSize } from './data'
import { patchLayer } from './useDocument'
import { Artwork } from './Artwork'
import { panelGeometry, textRisk } from './geometry'
export default function Workspace({
  d: design,
  i,
  l,
  sel,
  select,
  switchFace,
  switchTab,
  busy,
  focus,
  commit,
}) {
  const [guide, setGuide] = useState(true)
  const [zoom, setZoom] = useState(1)
  const [boxes, setBoxes] = useState([])
  const drag = useRef(null)
  const [transient, setTransient] = useState(null)
  const d = transient ?? design
  useEffect(() => {
    setZoom(1)
  }, [i, design.product])
  const { w, h, top, radius } = panelGeometry(d.product, i)
  const [size, resize] = useState(1)
  const main = useRef()

  const labels = faceLabels(d.product, l)
  useLayoutEffect(() => {
    const el = main.current
    const measure = () => {
      const small = window.innerWidth <= 800
      resize(
        Math.min((el.clientWidth - (small ? 74 : 104)) / w, (el.clientHeight - (small ? 64 : 112)) / h, 6.5),
      )
    }
    const obs = new ResizeObserver(measure)
    obs.observe(el)
    measure()
    return () => obs.disconnect()
  }, [w, h])
  const width = Math.max(90, size * w * zoom)
  const corner = (offset) =>
    [top, top, radius, radius].map((r) => (Math.max(0, r - offset) * width) / w + 'px').join(' ')
  const risk = boxes.some((box) => textRisk(d, i, box))
  const box = boxes.find((layer) => layer.id === sel?.id)

  function dragStart(b, x, y, resizing = false) {
    select(b)
    drag.current = { b, x, y, resizing }
  }
  function dragMove(x, y) {
    const g = drag.current
    if (!g) return
    const dx = x - g.x,
      dy = y - g.y
    if (!g.faces && Math.abs(dx) + Math.abs(dy) < 0.35) return
    const snap = (v, max) => (Math.abs(max * 0.5 - v) < 0.65 ? max * 0.5 : Math.min(max, Math.max(0, v)))
    const scale = Math.hypot(x - g.b.x, y - g.b.y) / Math.max(1, Math.hypot(g.x - g.b.x, g.y - g.b.y))
    const next = g.resizing
      ? { size: Math.min(maxSize(g.b.type), Math.max(1, g.b.size * scale)) }
      : { x: snap(g.b.x + dx, w), y: snap(g.b.y + dy, h) }
    g.faces = patchLayer(design, i, g.b.id, next)
    setTransient({ ...design, faces: g.faces })
  }
  function dragEnd(event) {
    if (drag.current?.faces && event.type === 'pointerup') commit({ faces: drag.current.faces })
    drag.current = null
    setTransient(null)
  }
  function locate(e) {
    const r = e.currentTarget.getBoundingClientRect()
    return [((e.clientX - r.left) * w) / r.width, ((e.clientY - r.top) * h) / r.height]
  }
  return (
    <div className="workspace">
      <div
        className="canvas-scroll"
        ref={main}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget || e.target.className === 'canvas-pad') select(null)
        }}
      >
        <div className="canvas-pad">
          <div className="canvas-box" style={{ width, aspectRatio: w + '/' + h }}>
            <div className="measure horizontal">
              <span>{w} mm</span>
            </div>
            <div className="measure vertical">
              <span>{h} mm</span>
            </div>
            <div
              className="surface"
              role="group"
              aria-label={l('Design canvas', '设计画布')}
              tabIndex={0}
              onPointerDown={(e) => {
                if (busy || drag.current || e.button !== 0) return
                const [x, y] = locate(e)
                if (e.target.dataset.resize && box) {
                  e.currentTarget.setPointerCapture(e.pointerId)
                  dragStart(box, x, y, true)
                  return
                }
                const found = [...boxes].reverse().find((a) => {
                  const c = Math.cos((a.angle * Math.PI) / 180),
                    sn = Math.sin((a.angle * Math.PI) / 180)
                  return (
                    Math.abs((x - a.x) * c + (y - a.y) * sn) < a.width / 2 + 1.5 &&
                    Math.abs((y - a.y) * c - (x - a.x) * sn) < a.height / 2 + 1.5
                  )
                })
                if (found) {
                  e.currentTarget.setPointerCapture(e.pointerId)
                  dragStart(found, x, y)
                } else switchTab('background')
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) dragMove(...locate(e))
              }}
              onPointerUp={dragEnd}
              onPointerCancel={dragEnd}
              onLostPointerCapture={dragEnd}
              onDoubleClick={() => {
                if (sel?.type === 'text') focus()
              }}
            >
              <Artwork design={d} face={i} res={12} onDraw={setBoxes} />
              {guide && (
                <>
                  <span
                    className="safe"
                    style={{ inset: 300 / h + '% ' + 300 / w + '%', borderRadius: corner(3) }}
                  />
                  <span className="trim" style={{ borderRadius: corner(0) }} />
                </>
              )}
              {box && (
                <div
                  className="layer-outline"
                  style={{
                    top: (box.y / h) * 100 + '%',
                    left: (box.x / w) * 100 + '%',
                    width: (box.width / w) * 100 + '%',
                    height: (box.height / h) * 100 + '%',
                    transform: 'translate(-50%,-50%) rotate(' + box.angle + 'deg)',
                  }}
                >
                  <span data-resize="start" title={l('Drag to resize', '拖动缩放')} />
                  <span data-resize="end" title={l('Drag to resize', '拖动缩放')} />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      <aside className="sides">
        {labels.map((label, j) => (
          <button disabled={busy} key={j} aria-pressed={i === j} onClick={() => switchFace(j)}>
            <span>
              <Artwork design={d} face={j} res={2} />
            </span>
            {label}
          </button>
        ))}
      </aside>
      <div className="canvas-tools">
        <button className="guide-btn" aria-pressed={guide} onClick={() => setGuide(!guide)}>
          <Ruler size={18} />
          {l('Guides', '辅助线')}
        </button>
        <div className="zoom">
          <IconButton
            label={l('Zoom out', '缩小')}
            action={() => setZoom(Math.max(0.5, zoom - 0.1))}
            disabled={zoom <= 0.51}
          >
            <Minus />
          </IconButton>
          <button onClick={() => setZoom(1)} title={l('Fit page', '适应页面')}>
            {Math.round(zoom * 100)}%
          </button>
          <IconButton
            label={l('Zoom in', '放大')}
            disabled={zoom >= 1.99}
            action={() => setZoom(Math.min(2, zoom + 0.1))}
          >
            <Plus />
          </IconButton>
        </div>
        {guide && (
          <div className="guide-key">
            <span>{l('Trim', '裁切')}</span>
            <span>{l('3 mm safe area', '3 mm 安全区')}</span>
          </div>
        )}
      </div>
      {risk && (
        <div className="risk">
          <Warning />
          {l('Check text visibility, fit and placement.', '请检查文字与底色、宽度和遮挡。')}
        </div>
      )}
    </div>
  )
}
