import { useCatalog, Availability } from './PublicCatalog'
import React, { useEffect, useState } from 'react'
import { AuthForm } from './customer/AuthForm'
import { useCustomer } from './customer/session'
import {
  ArrowRight,
  CheckCircle,
  CircleNotch,
  CloudArrowUp,
  DownloadSimple,
  HardDrive,
} from '@phosphor-icons/react'
import { Modal } from './ui'
import { Artwork, proof } from './Artwork'
import { products, flavours, colours, price, fmt, faceLabels, quoteNote } from './data'
import { orderPayload, orderFiles } from './order'
import './checkout.css'

const online = import.meta.env.MODE === 'cloudflare'

function confirmation(l) {
  return l(
    'We’ve saved your request for review. No email was sent, no payment was taken and production hasn’t started.',
    '网站已收到并保存询价单，未发送邮件、收取款项或安排生产。',
  )
}

// A lost response can outlive the dialog. Retain just the unconfirmed attempt for this
// immutable design, without putting contact details in drafts or browser storage.
const pendingRequests = new WeakMap()

function localDate() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

function savedSummary(receipt, rows, notes, l) {
  const { contact, id, createdAt } = receipt
  const text = [
    online
      ? l('untea’d · Quote request', 'untea’d · 询价单')
      : l('untea’d · Local quote request', 'untea’d · 本地询价单'),
    id,
    new Date(createdAt).toLocaleString(l('en-AU', 'zh-CN')),
    '',
    ...rows.map(([key, value]) => `${key}    ${value}`),
    ...notes,
    '',
    ...[
      [l('Name', '姓名'), contact.name],
      [l('Email', '电子邮箱'), contact.email],
      [l('Company', '公司'), contact.company],
      [l('Delivery postcode', '收货邮编'), contact.postcode],
      [l('Preferred delivery date', '期望收货日期'), contact.date],
      [l('Order notes', '订单备注'), contact.notes],
    ]
      .filter(([, v]) => v)
      .map(([key, value]) => `${key}    ${value}`),
    '',
    online
      ? confirmation(l)
      : l(
          'Saved locally only. No email sent, payment collected or production scheduled.',
          '仅保存在本机，未发送邮件、收取款项或安排生产。',
        ),
  ]
  return 'data:text/plain;charset=utf-8,' + encodeURIComponent('\uFEFF' + text.join('\r\n'))
}

export default function Checkout({ d, l, close, finish, prefill }) {
  const { user, loading, refresh } = useCustomer()
  const owner = user?.id ?? null
  const [signing, signIn] = useState(false)
  const [typed, setTyped] = useState({})
  useEffect(() => {
    window.dispatchEvent(new Event('catalog-refresh'))
  }, [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [receipt, setReceipt] = useState(null)
  const previous = {
    name: user?.name,
    email: user?.email,
    ...prefill,
    ...pendingRequests.get(d)?.contact,
    ...typed,
  }
  function login(event) {
    const entries = new FormData(event.currentTarget.form)
    setTyped(Object.fromEntries([...entries].filter(([, v]) => v.trim())))
    signIn(true)
  }
  const files = orderFiles(d)
  const product = products[d.product]
  const box = d.product === 'gift'
  const current = useCatalog()
  const catalog = receipt?.catalog ?? current
  const quote = price(d, catalog, l)
  const unit = box ? l('boxes', '盒') : l('strips', '条')
  const title = l(...product.title)
  const qty = `${fmt(d.quantity)} ${unit}`
  const specs = [
    [l('Card stock', '纸张'), `${d.paper} ${l('gsm textured card', '克细纹卡纸')}`],
    [l('Tea', '茶味'), l(...flavours[d.flavour])],
    [l('Capsules', '胶囊颜色'), l(...colours[d.colour])],
    [l('Quantity', '数量'), qty],
    [box ? l('Per box', '每盒参考价') : l('Per strip', '每条参考价'), quote?.unit],
  ]
  const totalLabel = l('Estimated total', '预估总价')
  const conditions = [
    l(
      'EXW China. Freight and import charges are extra. Final pricing depends on artwork, tea and packaging.',
      '中国工厂交货（EXW），运费及进口费用另计。最终价格按印稿、茶味和包装另行核定。',
    ),
  ]
  const note = quoteNote(d, l, catalog)
  if (note) conditions.push(note)
  const optional = <span>{l('optional', '选填')}</span>

  async function submit(event) {
    event.preventDefault()
    if (busy || loading || !quote) return
    const contact = Object.fromEntries([...new FormData(event.currentTarget)].map(([k, v]) => [k, v.trim()]))
    setBusy(true)
    setError('')
    try {
      let pending = pendingRequests.get(d)
      if (
        !pending ||
        pending.owner !== owner ||
        pending.totalCents !== quote.totalCents ||
        JSON.stringify(pending.contact) !== JSON.stringify(contact)
      ) {
        const preview = await proof({ ...d, files }, l)
        const body = JSON.stringify(orderPayload(d, contact, preview, catalog, owner))
        pending = { owner, contact, preview, body, totalCents: quote.totalCents }
        pendingRequests.set(d, pending)
      }
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: pending.body,
        signal: AbortSignal.timeout(60000),
      })
      if (response.status === 429) {
        setError(l('Too many requests. Wait a minute and try again.', '提交过于频繁，请稍等一分钟后重试。'))
        return
      }
      const result = await response.json()
      if (!response.ok || !result.id) {
        if (response.status === 409) window.dispatchEvent(new Event('catalog-refresh'))
        if (response.status === 401) await refresh()
        const messages = {
          401: l(
            'Your account changed. Check your sign-in and try again.',
            '登录状态已变更，请确认账户后重试。',
          ),
          409: l(
            'The request no longer matches. Save your design, reload and check the estimate before retrying.',
            '询价信息或价格已变动。请先保存设计，刷新后核对估价再提交。',
          ),
          413: l(
            'The artwork is too large. Reduce the file size and retry.',
            '设计文件过大，请减小文件后重试。',
          ),
        }
        setError(
          messages[response.status] ??
            l(
              result.error || 'Please check your details and retry.',
              '未能保存，请核对联系信息及设计文件后重试。',
            ),
        )
        return
      }
      setReceipt({ ...result, preview: pending.preview, contact, catalog })
      pendingRequests.delete(d)
    } catch {
      setError(
        online
          ? l(
              'We couldn’t confirm your request. Check your connection and try again.',
              '未能确认询价单是否已提交，请检查网络后重试。',
            )
          : l(
              'Could not confirm your request. Check that the local site is running and try again.',
              '未能确认询价单是否已保存。请检查本地网站是否运行正常，并重试。',
            ),
      )
    } finally {
      setBusy(false)
    }
  }

  if (receipt) {
    const rows = [
      [l('Packaging', '包装款式'), title],
      [l('Finished size', '成品尺寸'), product.size + ' mm'],
      [l('Flat size', '展开尺寸'), product.flat + ' mm'],
      ...specs,
      ...files.map((f) => [l('Artwork', '原稿'), f.name]),
      ...d.faces.flatMap((face, i) =>
        face.layers
          .filter((layer) => layer.type === 'image')
          .map((layer) => [
            faceLabels(d.product, l)[i],
            layer.file + ' · ' + l('page ', '第 ') + (layer.page || 1) + l('', ' 页'),
          ]),
      ),
      [totalLabel, quote.total],
    ]
    return (
      <Modal
        key="saved"
        title={
          online ? l('Quote request received', '已收到询价单') : l('Quote request saved', '询价单已保存')
        }
        close={finish}
      >
        <div className="checkout-success">
          <CheckCircle size={56} weight="light" />
          <div role="status">
            <span>{online ? l('Request number', '询价单号') : l('Order number', '订单号')}</span>
            <strong>{receipt.id}</strong>
          </div>
          <p>
            {title} · {qty} · {quote.total}
          </p>
          <p>
            {online
              ? confirmation(l)
              : l(
                  'This trial order is stored on this computer only. No email was sent, no payment was taken and production has not started.',
                  '试用订单仅保存在本机，未发送邮件、收取款项或安排生产。',
                )}
          </p>
          <div className="checkout-downloads">
            <a href={savedSummary(receipt, rows, conditions, l)} download={receipt.id + '.txt'}>
              <DownloadSimple size={18} />
              {online ? l('Request summary', '下载询价摘要') : l('Order summary', '下载订单摘要')}
            </a>
            <a href={receipt.preview} download={receipt.id + '.png'}>
              <DownloadSimple size={18} />
              {l('Artwork preview', '下载设计预览')}
            </a>
          </div>
          {user && (
            <a className="btn primary" href="/account">
              {l('View my orders', '查看我的订单')} <ArrowRight size={18} />
            </a>
          )}
          <button
            className={user ? '' : 'btn primary'}
            onClick={location.pathname.startsWith('/account') ? () => location.assign('/') : finish}
          >
            {l('Back to home', '返回首页')}
            <ArrowRight size={18} />
          </button>
        </div>
      </Modal>
    )
  }

  if (signing && !user)
    return (
      <Modal key="customer" title={l('Customer account', '客户账户')} close={() => signIn(false)}>
        <AuthForm l={l} onSuccess={() => signIn(false)} />
      </Modal>
    )
  return (
    <Modal wide title={l('Request a quote', '提交询价单')} close={busy ? undefined : close}>
      <form className="checkout-form" onSubmit={submit} aria-busy={busy}>
        <aside className="checkout-summary" aria-label={l('Order summary', '订单概览')}>
          <div className="checkout-product">
            <Artwork design={d} res={3} aria-label={title} />
            <div>
              <strong>{title}</strong>
              <span>{product.size} mm</span>
            </div>
          </div>
          <dl>
            {specs.map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {files.length > 0 && (
            <p style={{ overflowWrap: 'anywhere' }}>
              {l('Original files to attach', '将附上原稿')} · {files.map((file) => file.name).join(', ')}
            </p>
          )}
          <Availability d={d} l={l} />
          <div className="checkout-total">
            <span>{totalLabel}</span>
            <strong>{quote?.total || '—'}</strong>
          </div>
          {conditions.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </aside>
        <div className="checkout-details">
          <div className="checkout-account">
            {user ? (
              <>
                <strong>{user.email}</strong>
                <span>
                  {l('This request will appear in My orders.', '提交后可在「我的订单」中查看和复订。')}
                </span>
              </>
            ) : (
              <>
                <button className="checkout-login" type="button" onClick={login} disabled={busy || loading}>
                  {l('Customer sign in or registration', '客户登录或注册')} <ArrowRight size={16} />
                </button>
                <span>
                  {l(
                    'Guest requests won’t appear in your order history.',
                    '游客提交的询价单不会出现在账户历史中。',
                  )}
                </span>
              </>
            )}
          </div>
          <fieldset key={owner ?? 'guest'} disabled={busy}>
            <label>
              {l('Full name', '姓名')}
              <input
                defaultValue={previous.name}
                name="name"
                autoComplete="name"
                maxLength={200}
                pattern=".*\S.*"
                required
              />
            </label>
            <label>
              {l('Company', '公司名称')} {optional}
              <input
                defaultValue={previous.company}
                name="company"
                autoComplete="organization"
                maxLength={250}
              />
            </label>
            <label className="checkout-full">
              {l('Email address', '电子邮箱')}
              <input
                name="email"
                defaultValue={previous.email}
                type="email"
                autoComplete="email"
                pattern=".+@.+\..+"
                maxLength={254}
                required
              />
            </label>
            <label>
              {l('Delivery postcode', '收货邮编')}
              <input
                defaultValue={previous.postcode}
                name="postcode"
                autoComplete="postal-code"
                maxLength={32}
                pattern=".*\S.*"
                required
              />
            </label>
            <label>
              {l('Delivery date', '期望收货日期')} {optional}
              <input defaultValue={previous.date} type="date" name="date" min={localDate()} />
            </label>
            <label className="checkout-full">
              {l('Order notes', '订单备注')} {optional}
              <textarea
                name="notes"
                defaultValue={previous.notes}
                maxLength={5000}
                rows={3}
                placeholder={l(
                  'Sample requests, special finishes or delivery details',
                  '样品需求、特殊工艺或收货说明',
                )}
              />
            </label>
          </fieldset>
          <p className="checkout-local">
            {online ? <CloudArrowUp size={20} /> : <HardDrive size={20} />}
            {online
              ? l(
                  'We’ll store your details, design, preview and any listed files in full to prepare your quote. Submitting won’t send an email, take payment or start production.',
                  '网站将保存联系信息、设计、预览图和设计中用到的完整原稿，用于报价。提交不会发送邮件、收取费用或安排生产。',
                )
              : l(
                  'Trial order. Your details and artwork are saved on this computer only. No email or payment will be sent.',
                  '本地试用订单。联系信息和设计稿仅保存在本机，不发送邮件，不收取费用。',
                )}
          </p>
          {error && <p role="alert">{error}</p>}
          <div className="checkout-actions">
            <button type="button" disabled={busy} onClick={close}>
              {l('Cancel', '取消')}
            </button>
            <button type="submit" className="btn primary" disabled={busy || loading || !quote}>
              {busy ? (
                <>
                  {online ? l('Submitting…', '提交中…') : l('Saving…', '保存中…')}
                  <CircleNotch size={18} className="spin" />
                </>
              ) : (
                <>
                  {online ? l('Submit request', '提交询价单') : l('Save quote request', '保存询价单')}
                  <ArrowRight size={18} />
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  )
}
