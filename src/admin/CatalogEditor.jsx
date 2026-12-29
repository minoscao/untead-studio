import { useEffect, useState } from 'react'
import { Plus, FloppyDisk, Trash, CaretRight } from '@phosphor-icons/react'
import { productIds, products, flavours, colours } from '../data'
import { fmt, price, presets, skuKey, stockKey, stripsPerUnit, validQty } from '../commerce'

const teas = Object.entries(flavours)
const caps = Object.entries(colours)
const cash = (n) => (n / 100).toFixed(2)
const whole = (value) => (/^\d+$/.test(value) ? Number(value) : NaN)
function cents(value) {
  return /^\d+(?:\.\d{1,2})?$/.test(value) ? Math.round(Number(value) * 100) : NaN
}

function SaveRow({ busy, dirty, reset, label, hint, invalid }) {
  return (
    <div className="ops-save">
      <span>{hint}</span>
      <button type="button" className="ops-link" disabled={!dirty || busy} onClick={reset}>
        还原
      </button>
      <button className="ops-btn ops-primary" type="submit" disabled={!dirty || busy || invalid}>
        <FloppyDisk />
        {busy ? '正在保存…' : label}
      </button>
    </div>
  )
}

export function SkuEditor({ data, busy, setDirty, save }) {
  const [choice, setChoice] = useState({
    product: productIds[0],
    paper: 300,
    flavour: 'jasmine',
    colour: 'white',
  })
  const sku = skuKey(choice)
  const [draft, setDraft] = useState(null)
  const [copyTo, setCopyTo] = useState([])
  const [quantity, setQuantity] = useState('2000')
  const { product, flavour, colour } = choice
  const unit = product === 'gift' ? '盒' : '条'
  const saved = data.prices[sku] || []
  const savedIds = Object.keys(data.prices).filter((id) => data.prices[id]?.length)
  const stocked = data.stock[stockKey(choice)]
  const cost = data.costs[flavour]
  const rows =
    draft ?? (saved.length ? saved.map(([n, c]) => [String(n), cash(c)]) : [[String(presets[0]), '']])
  const dirty = !!(draft && (draft.length || saved.length)) || copyTo.length > 0
  useEffect(() => setDirty(dirty), [dirty])
  const parsed = rows.map(([min, amount]) => [whole(min), cents(amount)])
  const badQty = parsed.some(([n], i) => !validQty(n) || (i > 0 && n <= parsed[i - 1][0]))
  const badPrice = parsed.some(([, c]) => !(c > 0 && c <= 1e8))
  const issue = badQty
    ? '起订量须为 1,000 到 1,000,000 的整数，按从小到大排列。'
    : badPrice && (dirty || rows.length !== 1)
      ? '输入有效的澳元单价，最多保留两位小数。'
      : ''
  const estimate = price(
    { ...choice, quantity: whole(quantity) },
    { prices: { [sku]: issue ? [] : parsed.filter(([, c]) => c) } },
    (_, zh) => zh,
  )
  const need = Number(quantity) * stripsPerUnit(product)
  function reset() {
    setDraft(null)
    setCopyTo([])
  }
  function select(next) {
    if (dirty && !confirm('切换 SKU 将放弃未保存的价格修改，确定切换？')) return
    reset()
    setChoice({ ...choice, ...next })
  }
  function edit(i, field, value) {
    setDraft(rows.map((r, index) => (index === i ? r.map((v, j) => (j === field ? value : v)) : r)))
  }
  function replace(next) {
    setDraft(next)
    if (!next.length) setCopyTo([])
  }
  async function submit(e) {
    e.preventDefault()
    if (!dirty || issue || busy) return
    if (!parsed.length && !confirm('移除 ' + sku + ' 的全部价格？前台将显示「询价确认」。')) return
    const prices = { [sku]: parsed.length ? parsed : null }
    if (copyTo.length) {
      const names = copyTo.map((id) => colours[id][1]).join('、')
      if (!confirm('将当前阶梯价格复制到「' + names + '」，覆盖这些颜色的所有原有档位，确定保存？')) return
      for (const id of copyTo) prices[skuKey({ ...choice, colour: id })] = parsed
    }
    if (await save({ prices })) reset()
  }
  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy}>
        <section className="ops-paper">
          <div className="ops-row ops-spread">
            <h2>选择商品规格</h2>
            <select
              aria-label="已定价 SKU"
              className="ops-jump"
              value=""
              disabled={!savedIds.length}
              onChange={(e) => {
                const [product, paper, flavour, colour] = e.target.value.split('.')
                select({ product, paper: Number(paper), flavour, colour })
              }}
            >
              <option value="" disabled>
                已定价 SKU · {savedIds.length}
              </option>
              {savedIds.map((id) => {
                const [p, paper, tea, cap] = id.split('.')
                return (
                  <option key={id} value={id}>
                    {[products[p].title[1], paper + ' gsm', flavours[tea][1], colours[cap][1]].join(' · ')}
                  </option>
                )
              })}
            </select>
          </div>
          <div className="ops-selectors">
            <label>
              包装款式
              <select value={product} onChange={(e) => select({ product: e.target.value })}>
                {productIds.map((p) => (
                  <option key={p} value={p}>
                    {products[p].title[1]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              纸张克重
              <select value={choice.paper} onChange={(e) => select({ paper: Number(e.target.value) })}>
                {[300, 400].map((n) => (
                  <option key={n} value={n}>
                    {n} gsm
                  </option>
                ))}
              </select>
            </label>
            <label>
              茶口味
              <select value={flavour} onChange={(e) => select({ flavour: e.target.value })}>
                {teas.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name[1]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              胶囊颜色
              <select value={colour} onChange={(e) => select({ colour: e.target.value })}>
                {caps.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name[1]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="ops-row ops-meta">
            <b>
              SKU <code>{sku}</code>
            </b>
            <span>库存 {stocked == null ? '待盘点' : fmt(stocked) + ' 条'}</span>
            <span>内部成本 {cost == null ? '未录入' : '¥' + cash(cost) + ' / 条'}</span>
          </div>
        </section>
        <div className="ops-columns">
          <section className="ops-paper">
            <div className="ops-row ops-spread">
              <h2>阶梯售价</h2>
              <button
                className="ops-link ops-danger"
                type="button"
                disabled={!rows.length}
                onClick={() => replace([])}
              >
                清空档位
              </button>
            </div>
            <p>按不超过订量的最高档计算。无适用档位时，前台显示「询价确认」。</p>
            <div className="ops-rates">
              <div className="ops-rate">
                <span>起订量（{unit}）</span>
                <span>单价（AUD / {unit}）</span>
              </div>
              {rows.map(([min, amount], index) => (
                <div className="ops-rate" key={index}>
                  <input
                    aria-label={'第' + (index + 1) + '档起订量'}
                    value={min}
                    inputMode="numeric"
                    pattern="[0-9]+"
                    maxLength={7}
                    required
                    onChange={(e) => edit(index, 0, e.target.value)}
                  />
                  <input
                    aria-label={'第' + (index + 1) + '档澳元单价'}
                    inputMode="decimal"
                    value={amount}
                    placeholder="未定价"
                    maxLength={10}
                    required
                    onChange={(e) => edit(index, 1, e.target.value)}
                  />
                  <button
                    className="ops-icon"
                    type="button"
                    aria-label={'删除第' + (index + 1) + '档'}
                    onClick={() => replace(rows.filter((_, i) => i !== index))}
                  >
                    <Trash />
                  </button>
                </div>
              ))}
              <button
                className="ops-link"
                type="button"
                disabled={rows.length >= 20}
                onClick={() => replace([...rows, ['', '']])}
              >
                <Plus />
                添加档位
              </button>
            </div>
            {issue && (
              <p className="ops-danger" role="alert">
                {issue}
              </p>
            )}
            {!!rows.length && (
              <details className="ops-replicate">
                <summary>
                  <CaretRight />
                  同步到其他颜色 {copyTo.length > 0 && '· 已选 ' + copyTo.length}
                </summary>
                <div className="ops-row">
                  {caps
                    .filter(([id]) => id !== colour)
                    .map(([id, name]) => (
                      <label key={id}>
                        <input
                          type="checkbox"
                          checked={copyTo.includes(id)}
                          onChange={(e) =>
                            setCopyTo(e.target.checked ? [...copyTo, id] : copyTo.filter((x) => x !== id))
                          }
                        />
                        {name[1]}
                      </label>
                    ))}
                </div>
              </details>
            )}
          </section>
          <section className="ops-paper ops-preview">
            <h2>前台试算</h2>
            <label>
              订购数量（{unit}）
              <input value={quantity} inputMode="numeric" onChange={(e) => setQuantity(e.target.value)} />
            </label>
            <div aria-live="polite">
              {!estimate ? (
                <p>输入 1,000 到 1,000,000 之间的整数。</p>
              ) : (
                <>
                  <p>
                    {estimate.row
                      ? fmt(estimate.row[0]) + ' ' + unit + '起 · ' + estimate.unit + ' / ' + unit
                      : '预估总价'}
                  </p>
                  <strong>{issue ? '请检查价格' : estimate.total}</strong>
                  <p>
                    需 {fmt(need)} 条{stocked != null && need > stocked ? '，库存不足' : ''}
                  </p>
                </>
              )}
            </div>
            <p>试算包含当前修改。人民币成本仅供内部参考。</p>
          </section>
        </div>
        <SaveRow
          {...{ busy, dirty, reset }}
          invalid={!!issue || (!rows.length && !saved.length)}
          label="保存售价"
          hint={
            dirty
              ? '尚未发布的修改'
              : saved.length
                ? '已发布 ' + saved.length + ' 档售价'
                : '当前 SKU 尚未定价'
          }
        />
      </fieldset>
    </form>
  )
}

export function Inventory({ data, setDirty, busy, save }) {
  const [changes, setChanges] = useState({})
  const count = Object.keys(changes).length
  const patch = { costs: {}, stock: {} }
  useEffect(() => setDirty(!!count), [count])
  let invalid = false
  function cell(key, label, cost = false) {
    const field = cost ? 'costs' : 'stock'
    const saved = data[field][key]
    const original = saved == null ? '' : cost ? cash(saved) : String(saved)
    const value = changes[key] ?? original
    const parsed = value === '' ? null : cost ? cents(value) : whole(value)
    const bad = parsed !== null && !(parsed >= 0 && parsed <= (cost ? 1e8 : 1e9))
    if (bad) invalid = true
    if (value !== original) patch[field][key] = parsed
    return (
      <td key={key}>
        <input
          aria-label={label}
          inputMode={cost ? 'decimal' : 'numeric'}
          maxLength={10}
          placeholder={cost ? '未录入' : '待盘点'}
          value={value}
          aria-invalid={bad}
          className={value !== original ? 'ops-edited' : ''}
          onChange={(e) => {
            const next = { ...changes }
            if (e.target.value === original) delete next[key]
            else next[key] = e.target.value
            setChanges(next)
          }}
        />
      </td>
    )
  }
  const rows = teas.map(([id, [, name]]) => (
    <tr key={id}>
      <th scope="row">{name}</th>
      {cell(id, name + '成本', true)}
      {caps.map(([colour, label]) =>
        cell(stockKey({ flavour: id, colour }), name + ' · ' + label[1] + '库存'),
      )}
    </tr>
  ))
  async function submit(e) {
    e.preventDefault()
    if (invalid || !count || busy) return
    if (
      Object.values(patch).some((dict) => Object.values(dict).includes(null)) &&
      !confirm('部分数值已清空，确定移除这些记录？')
    )
      return
    const updates = Object.fromEntries(Object.entries(patch).filter(([, table]) => Object.keys(table).length))
    if (await save(updates)) setChanges({})
  }
  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy}>
        <section className="ops-paper">
          <h2>按口味与颜色盘点</h2>
          <p>库存单位为条，1 条 3 颗。空白表示待盘点，0 表示无库存。每条成本以人民币计，仅管理员可见。</p>
          <p className="ops-scroll-hint">左右滑动表格查看其他颜色</p>
          <div className="ops-grid" tabIndex={0} role="region" aria-label="库存和每条成本">
            <table>
              <thead>
                <tr>
                  <th scope="col">口味</th>
                  <th scope="col">成本 ¥ / 条</th>
                  {caps.map(([id, name]) => (
                    <th key={id} scope="col">
                      <i style={{ background: name[2] }} />
                      {name[1]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>{rows}</tbody>
            </table>
          </div>
        </section>
        <SaveRow
          busy={busy}
          dirty={!!count}
          invalid={invalid}
          reset={() => setChanges({})}
          label="保存库存与成本"
          hint={
            invalid
              ? '请检查标红单元格，库存需为非负整数，成本最多保留两位小数。'
              : count
                ? count + ' 项待保存'
                : teas.length + ' 种口味 · ' + caps.length + ' 种颜色'
          }
        />
      </fieldset>
    </form>
  )
}
