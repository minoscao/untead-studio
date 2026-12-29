import { useCatalog, Availability } from './PublicCatalog'
import { useEffect, useState } from 'react'
import { ArrowRight, CircleNotch, DownloadSimple } from '@phosphor-icons/react'
import { products, price, fmt, faceLabels, colours, flavours, quoteNote } from './data'
import { Artwork, riskFaces, proof } from './Artwork'
import { Modal } from './ui'
import { resolutionWarnings, targetPpi } from './resolution'
export default function Preview({ d, l, close, order }) {
  const [side, setSide] = useState(0)
  const [saving, wait] = useState(false)
  const [error, fail] = useState('')
  const labels = faceLabels(d.product, l)
  const { low, unknown } = resolutionWarnings(d)
  const sides = (indices) => indices.map((n) => labels[n]).join(l(', ', '、'))
  const [risks, setRisks] = useState(null)
  const catalog = useCatalog()
  const note = quoteNote(d, l, catalog)
  useEffect(() => {
    let current = true
    riskFaces(d)
      .then((indices) => {
        if (current) setRisks(indices)
      })
      .catch(() => {
        if (current)
          fail(
            l(
              'Could not check your artwork. Close and reopen the preview to retry.',
              '设计检查失败，请关闭预览后重试。',
            ),
          )
      })
    return () => {
      current = false
    }
  }, [d])
  const est = price(d, catalog, l),
    p = products[d.product]
  async function download() {
    wait(true)
    try {
      const link = document.createElement('a')
      link.href = await proof(d, l)
      link.download = 'untead-' + d.product + '-preview.png'
      link.click()
    } catch {
      fail(l('Unable to prepare preview. Try again.', '预览生成失败，请重试。'))
    } finally {
      wait(false)
    }
  }
  return (
    <Modal wide title={l('Preview your design', '预览设计')} close={close}>
      <div className="preview-body">
        <div className="preview-art">
          <Artwork design={d} face={side} res={12} />
          <div>
            {labels.map((label, j) => (
              <button key={j} aria-pressed={j === side} onClick={() => setSide(j)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="proof-details">
          <h3>{l(...p.title)}</h3>
          <p>
            {p.size} mm · {d.paper} gsm
          </p>
          <p>
            {l(...flavours[d.flavour])} · {l(...colours[d.colour])}
          </p>
          <p>
            {fmt(d.quantity)} {d.product === 'gift' ? l('boxes', '盒') : l('strips', '条')}{' '}
            {est.row && (
              <>
                {' '}
                · {est.unit} {d.product === 'gift' ? l('per box', '每盒') : l('per strip', '每条')}
              </>
            )}
          </p>
          <Availability d={d} l={l} />
          <hr />
          <p>{l('Estimated total', '预估总价')}</p>
          <h3>{est.total}</h3>
          {note && <p className="notice">{note}</p>}
          <p>
            {l('EXW China. Freight and import charges are extra.', '中国工厂交货价，运费与进口费用另计。')}
          </p>
          <p>
            {l(
              'Check each side, including the capsule position. Colours, dieline and bleed will be confirmed on the print proof.',
              '请逐面核对设计和胶囊位置，实际颜色、刀版与出血以印前校样为准。',
            )}
          </p>
          {risks?.length > 0 && (
            <p className="notice" role="alert">
              {l('Check text contrast, fit and placement on ', '请检查')}
              {sides(risks)}
              {l('.', '的文字颜色、宽度和遮挡情况。')}
            </p>
          )}
          {low.length > 0 && (
            <p className="notice" role="alert">
              {l(
                `Images on ${sides(low)} are below ${targetPpi} ppi. Reduce their size or use higher-resolution originals.`,
                `${sides(low)}有图片低于 ${targetPpi} ppi。建议缩小图片或换用更高像素的原图。`,
              )}
            </p>
          )}
          {unknown.length > 0 && (
            <p className="notice">
              {l(
                `Check the original image size on ${sides(unknown)} before printing.`,
                `请在印前核对${sides(unknown)}的原图尺寸。`,
              )}
            </p>
          )}
          {error && <p role="alert">{error}</p>}
          <button className="btn primary" disabled={!risks} onClick={order}>
            {l('Request a quote', '提交询价单')}
            <ArrowRight />
          </button>
          <button className="panel-btn" disabled={saving} onClick={download}>
            {saving ? <CircleNotch className="spin" /> : <DownloadSimple />}
            {l('Download preview', '下载预览图')}
          </button>
        </div>
      </div>
    </Modal>
  )
}
