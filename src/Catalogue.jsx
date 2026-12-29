import { useState } from 'react'
import { ArrowUpRight, ArrowRight, UploadSimple } from '@phosphor-icons/react'
import { fmt, price, products, productIds, faceLabels } from './data'
import { presets } from './commerce'
import { standard, VariantFields, useCatalog } from './PublicCatalog'
import { GuideLink } from './PrintGuide'
import { OrderOptions } from './OrderOptions'
import { Modal } from './ui'
import './catalogue.css'

// Compare the same order quantity across formats. Boxes and strips have different unit sizes.

export function Packaging({ l, quantity, setQuantity, openQuote }) {
  const catalog = useCatalog()
  return (
    <section className="wrap section packaging" id="packaging">
      <div className="section-head">
        <h2>{l('Choose your packaging', '选择包装款式')}</h2>
        <div
          className="compare-qty"
          role="group"
          aria-label={l('Compare unit prices by quantity', '按订量比较单价')}
        >
          <span>{l('Order quantity', '订购数量')}</span>
          <div>
            {presets.map((q) => (
              <button key={q} aria-pressed={q === quantity} onClick={() => setQuantity(q)}>
                {fmt(q)}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="product-row">
        {productIds.map((id) => {
          const p = products[id]
          const rate = price({ product: id, quantity, ...standard }, catalog, l)
          const each = id === 'gift' ? l('per box', '每盒') : l('per strip', '每条')
          return (
            <button
              key={id}
              className={'product product-' + id}
              aria-haspopup="dialog"
              onClick={() => openQuote(id, quantity)}
            >
              <div className="product-img">
                <img src={'/images/' + p.image + '.jpg'} alt="" loading="lazy" />
              </div>
              <div className="product-name">
                {l(...p.title)}
                <ArrowUpRight size={18} />
              </div>
              <span>{l(...p.desc)}</span>
              <small>{p.size} mm</small>
              <div className="product-rate">
                <b>{rate.unit}</b> {rate.row && each}
              </div>
            </button>
          )
        })}
      </div>
      <div className="rate-caption">
        <p aria-live="polite">
          {l(
            `For ${fmt(quantity)} strips or boxes with Jasmine Green Tea, white capsules and 300 gsm card. Select a format to change the options.`,
            `按 ${fmt(quantity)} 条或盒、茉莉绿茶、白色胶囊和 300 克卡纸对比。选择款式可更换配置。`,
          )}
        </p>
        <a href="#pricing" className="more">
          {l('Full pricing', '完整价格表')} <ArrowRight />
        </a>
      </div>
    </section>
  )
}

export function QuickQuote({ initial, l, start, close }) {
  const [options, setOptions] = useState(initial)
  const { product, quantity, paper } = options
  const item = products[product]
  const estimate = price(options, useCatalog(), l)
  const commit = (changes) => setOptions((current) => ({ ...current, ...changes }))
  const proceed = (tab) => start(product, undefined, tab, quantity, paper, options)
  return (
    <Modal wide title={l('Quick estimate', '快速估价')} close={close}>
      <div className="quick-quote">
        <div className="quote-gallery">
          <div className={'product-img product-' + product}>
            <img key={product} src={'/images/' + item.image + '.jpg'} alt={l(...item.title)} />
          </div>
          <div className="quote-formats" role="group" aria-label={l('Packaging', '包装款式')}>
            {productIds.map((id) => (
              <button
                type="button"
                key={id}
                className={'product-' + id}
                aria-pressed={product === id}
                onClick={() => commit({ product: id })}
              >
                <img src={'/images/' + products[id].image + '.jpg'} alt="" />
                {l(...products[id].title)}
              </button>
            ))}
          </div>
        </div>
        <div className="quote-form">
          <div className="quote-title">
            <h2>{l(...item.title)}</h2>
            <GuideLink product={product} l={l} />
          </div>
          <p className="quote-size">
            {item.size} mm · {faceLabels(product, l).length} {l('printable sides', '个印刷面')}
          </p>
          <VariantFields d={options} commit={commit} l={l} />
          <OrderOptions d={options} commit={commit} l={l} />
          <div className="quote-total" aria-live="polite">
            <span>{l('Estimated total', '预估总价')}</span>
            <b>{estimate?.total ?? '—'}</b>
          </div>
          <p className="quote-terms">
            {l(
              'Includes tea and printing. EXW China, excluding freight and import charges.',
              '含茶与印刷，中国工厂交货价，不含运费和进口费用。',
            )}
          </p>
          <div className="quote-actions">
            <button disabled={!estimate} className="btn primary" onClick={() => proceed('templates')}>
              {l('Choose a template', '选择模板')} <ArrowRight size={18} />
            </button>
            <button disabled={!estimate} className="btn outline" onClick={() => proceed('uploads')}>
              <UploadSimple size={18} /> {l('Upload artwork', '上传设计稿')}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
