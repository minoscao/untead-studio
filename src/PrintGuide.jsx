import { useState } from 'react'
import { createPortal } from 'react-dom'
import { DownloadSimple, Ruler } from '@phosphor-icons/react'
import { products, faceLabels } from './data'
import { panelGeometry } from './geometry'
import { guideSvg } from './guideGeometry'
import { Modal } from './ui'
import './print-guide.css'

function PrintGuide({ product, face, l, close }) {
  const [side, select] = useState(face)
  const item = products[product]
  const labels = faceLabels(product, l)
  const layout = panelGeometry(product, side)
  const shaded = layout.slot || layout.pocket || layout.holes.length > 0
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(guideSvg(layout))
  const name = faceLabels(product, (en) => en)
    [side].toLowerCase()
    .replaceAll(' ', '-')
  return (
    <Modal title={l('Artwork guide', '印稿指南')} close={close}>
      <div className="print-guide">
        <div className="guide-sides" role="group" aria-label={l('Design side', '选择印刷面')}>
          {labels.map((label, i) => (
            <button key={i} type="button" aria-pressed={side === i} onClick={() => select(i)}>
              {label}
            </button>
          ))}
        </div>
        <figure>
          <figcaption aria-live="polite">
            <span>
              {l(...item.title)} · {labels[side]}
            </span>
            <strong>
              {layout.w} × {layout.h} mm
            </strong>
          </figcaption>
          <img src={url} alt={l(`Layout for ${labels[side]}`, `${labels[side]}印刷面布局`)} />
          <div className="guide-legend">
            <span>{l('Trim', '裁切线')}</span>
            <span>{l('3 mm margin', '3 mm 安全线')}</span>
            {shaded && <span>{l('Keep clear', '需避让')}</span>}
          </div>
        </figure>
        <dl>
          <div>
            <dt>{l('Finished size', '成品尺寸')}</dt>
            <dd>{item.size} mm</dd>
          </div>
          <div>
            <dt>{l('Flat size', '展开尺寸')}</dt>
            <dd>{item.flat} mm</dd>
          </div>
        </dl>
        <p>
          {l(
            'Keep text and logos inside the dashed line. Remove the guide before uploading. Bleed and cuts are confirmed at proofing.',
            '文字和标志请放在虚线内，上传前移除参考线。出血和刀版以印前校样为准。',
          )}
        </p>
        <a className="btn primary" href={url} download={`untead-${product}-${name}-guide.svg`}>
          <DownloadSimple size={20} />
          {l(`Download SVG · ${labels[side]}`, `下载${labels[side]} SVG`)}
        </a>
      </div>
    </Modal>
  )
}

export function GuideLink({ product, l, compact = false, face = 0 }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        className={compact ? 'guide-link compact' : 'guide-link'}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Ruler size={18} />
        {l('Artwork guide', '印稿指南')}
      </button>
      {open &&
        createPortal(
          <PrintGuide product={product} face={face} l={l} close={() => setOpen(false)} />,
          document.body,
        )}
    </>
  )
}
