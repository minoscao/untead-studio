import { Check } from '@phosphor-icons/react'
import { fmt, products, tiers, price, quoteNote } from './data'

export function OrderOptions({ d, l, commit }) {
  const gift = d.product === 'gift',
    p = products[d.product],
    est = price(d),
    note = quoteNote(d, l)
  return (
    <>
      <div className="field">
        <span>{l('Fine-textured card', '细纹卡纸')}</span>
        <div className="choice" role="group" aria-label={l('Paper weight', '纸张克重')}>
          {[300, 400].map((n) => (
            <button key={n} aria-pressed={d.paper === n} onClick={() => commit({ paper: n })}>
              {n} gsm {d.paper === n && <Check size={14} />}
            </button>
          ))}
        </div>
      </div>
      <label className="field">
        <span>
          {l('Quantity', '数量')} · {gift ? l('boxes', '盒') : l('strips', '条')}
        </span>
        <input
          type="number"
          min="1000"
          max="1000000"
          step="1"
          inputMode="numeric"
          value={d.quantity}
          aria-invalid={!est}
          onChange={(e) => commit({ quantity: e.target.value === '' ? '' : Number(e.target.value) })}
        />
      </label>
      <div className="qty-row" role="group" aria-label={l('Price breaks', '阶梯订量')}>
        {tiers[p.tier].map(([n]) => (
          <button aria-pressed={d.quantity === n} key={n} onClick={() => commit({ quantity: n })}>
            {n / 1000}k
          </button>
        ))}
      </div>
      {!est ? (
        <p role="alert">
          {l('Enter 1,000–1,000,000 whole units.', '请输入 1,000 到 1,000,000 之间的整数。')}
        </p>
      ) : (
        <>
          <p className="price-unit">
            {fmt(d.quantity * (gift ? 15 : 3))} {l('cups', '杯')} · {est.unit}{' '}
            {gift ? l('per box', '每盒') : l('per strip', '每条')}
          </p>
          {note && <p className="notice">{note}</p>}
        </>
      )}
    </>
  )
}
