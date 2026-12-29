import { Check } from '@phosphor-icons/react'
import { fmt, quantities, price, quantityLabel, quoteNote } from './commerce'
import { Availability, useCatalog } from './PublicCatalog'

export function OrderOptions({ d, l, commit }) {
  const gift = d.product === 'gift',
    catalog = useCatalog(),
    est = price(d, catalog, l),
    note = quoteNote(d, l, catalog)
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
          {l('Order quantity', '订购数量')} · {gift ? l('boxes', '盒') : l('strips', '条')}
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
        {quantities(d, catalog).map((n) => (
          <button aria-pressed={d.quantity === n} key={n} onClick={() => commit({ quantity: n })}>
            {n % 1000 === 0 ? n / 1000 + 'k' : fmt(n)}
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
            {quantityLabel(d, l)}
            {est.row && (
              <>
                {' '}
                · {est.unit} {gift ? l('per box', '每盒') : l('per strip', '每条')}
              </>
            )}
          </p>
          <Availability d={d} l={l} />
          {note && <p className="notice">{note}</p>}
        </>
      )}
    </>
  )
}
