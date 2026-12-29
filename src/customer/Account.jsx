import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowClockwise, Globe, Key, Package, Plus, SignOut } from '@phosphor-icons/react'
import { Logo, Modal } from '../ui'
import { colours, flavours, products } from '../data'
import { fmt, price } from '../commerce'
import { useCatalog } from '../PublicCatalog'
import { AuthForm, errorText } from './AuthForm'
import { useCustomer, customerRequest, orderAsset } from './session'

export { AuthForm }

function Retry({ l, retry }) {
  return (
    <div className="account-retry" role="alert">
      {l('Could not load your information.', '暂时无法加载信息。')}
      <button type="button" onClick={retry}>
        <ArrowClockwise size={18} />
        {l('Try again', '重试')}
      </button>
    </div>
  )
}

function ArtworkThumb({ order, l }) {
  const [failed, setFailed] = useState(false)
  return (
    <div className="order-thumb">
      {failed ? (
        <span>{l('Preview unavailable', '预览暂不可用')}</span>
      ) : (
        <img
          loading="lazy"
          src={orderAsset(order.id, 'preview.png')}
          alt={l('Artwork preview', '原稿预览')}
          onError={() => setFailed(true)}
        />
      )}
    </div>
  )
}

function OrderSummary({ order, l }) {
  const { design: d, createdAt, id } = order
  const unit = d.product === 'gift' ? l('boxes', '盒') : l('strips', '条')
  // Keep previous orders readable if a product or option leaves the catalogue.
  const label = (labels, id) => (Array.isArray(labels) ? l(...labels) : id)
  return (
    <div className="order-summary">
      <div className="order-meta">
        <time dateTime={createdAt}>
          {new Date(createdAt).toLocaleDateString(l('en-AU', 'zh-CN'), {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          })}
        </time>
        <span>{id}</span>
      </div>
      <h2>
        {label(products[d.product]?.title, d.product)} · {fmt(d.quantity)} {unit}
      </h2>
      <p>
        {label(flavours[d.flavour], d.flavour)} · {label(colours[d.colour], d.colour)} · {d.paper}{' '}
        {l('gsm', '克卡纸')}
      </p>
      <span className="order-state">
        {order.status === 'quote_requested' ? l('Quote requested', '已提交询价') : order.status}
      </span>
    </div>
  )
}

function OrderDetails({ order, l }) {
  const { design, contact, files, reorderOf } = order
  const catalog = useCatalog()
  const estimate = price(design, catalog, l)
  const original = design.indicativeAUD?.total
  const rows = [
    [l('Original estimate', '原单预估总价'), original || l('Quote on request', '询价确认')],
    [l('Current estimate', '当前预估总价'), estimate?.total || l('Quote on request', '询价确认')],
    [l('SKU', '商品编码'), design.sku],
    [
      l('Finished size', '成品尺寸'),
      design.specifications?.finishedMm && design.specifications.finishedMm + ' mm',
    ],
    [l('Original files', '设计原稿'), files?.map((f) => f.name).join(', ')],
    [l('Contact', '联系人'), contact?.name],
    [l('Email address', '电子邮箱'), contact?.email],
    [l('Company', '公司'), contact?.company],
    [l('Delivery postcode', '收货邮编'), contact?.postcode],
    [l('Requested date', '期望交期'), contact?.date],
    [l('Notes', '备注'), contact?.notes],
    [l('Reordered from', '来自订单'), reorderOf],
  ]
  return (
    <div className="order-detail">
      <ArtworkThumb {...{ order, l }} />
      <div>
        <OrderSummary {...{ order, l }} />
        <dl>
          {rows
            .filter(([, v]) => v)
            .map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
        </dl>
      </div>
    </div>
  )
}

function Orders({ l, onReorder, start }) {
  const { setUser } = useCustomer()
  const [orders, setOrders] = useState(null)
  const [refresh, setRefresh] = useState(0)
  const [pending, setPending] = useState(null)
  const [error, setError] = useState(null)
  const [detail, setDetail] = useState(null)
  useEffect(() => {
    let active = true
    setOrders(null)
    customerRequest('/orders')
      .then(({ orders }) => {
        if (active) setOrders(orders)
      })
      .catch((err) => {
        if (!active) return
        if (err.status === 401) setUser(null)
        else setOrders(false)
      })
    return () => {
      active = false
    }
  }, [refresh, setUser])

  async function open(order, reorder) {
    if (pending) return
    setError(null)
    setPending({ id: order.id, reorder })
    let loaded = false
    try {
      const full = detail || (await customerRequest('/orders/' + encodeURIComponent(order.id))).order
      loaded = true
      if (reorder) await onReorder(full)
      else setDetail(full)
    } catch (err) {
      if (err.status === 401) setUser(null)
      else setError({ id: order.id, restoring: loaded })
    } finally {
      setPending(null)
    }
  }

  const retry = (order) =>
    error?.id === order.id && (
      <p role="alert">
        {error.restoring
          ? l('Could not restore the original artwork. Please try again.', '未能完整恢复原设计，请重试。')
          : l('Could not open this order. Please try again.', '暂时无法打开此订单，请重试。')}
      </p>
    )
  const repeat = (order) => (
    <button className="btn primary" disabled={!!pending} onClick={() => open(order, true)}>
      <ArrowClockwise size={18} />
      {pending?.id === order.id && pending.reorder ? l('Opening…', '正在打开…') : l('Reorder', '再次下单')}
    </button>
  )
  const info = l(
    'Reorder opens an editable copy. Review the quantity and current price before submitting.',
    '再次下单会打开设计副本，请核对数量和当前报价后再提交。',
  )
  return (
    <section>
      <div className="account-title">
        <h1>{l('My orders', '我的订单')}</h1>
        <button className="btn outline" disabled={!!pending} onClick={() => start()}>
          <Plus size={18} />
          {l('New design', '新建设计')}
        </button>
      </div>
      {orders === null ? (
        <p role="status">{l('Loading orders…', '正在加载订单…')}</p>
      ) : !orders ? (
        <Retry l={l} retry={() => setRefresh((n) => n + 1)} />
      ) : !orders.length ? (
        <div className="account-empty">
          <Package size={52} weight="light" />
          <h2>{l('No orders yet', '还没有订单')}</h2>
          <p>
            {l(
              'Quote requests you submit while signed in will appear here.',
              '登录后提交的询价单将显示在这里。',
            )}
          </p>
        </div>
      ) : (
        <>
          <p className="account-note">{info}</p>
          <ul className="order-list">
            {orders.map((order) => (
              <li key={order.id} aria-busy={pending?.id === order.id}>
                <ArtworkThumb {...{ order, l }} />
                <OrderSummary {...{ order, l }} />
                <div className="order-actions">
                  <button className="btn outline" disabled={!!pending} onClick={() => open(order, false)}>
                    {pending?.id === order.id && !pending.reorder
                      ? l('Opening…', '正在打开…')
                      : l('Order details', '订单详情')}
                  </button>
                  {repeat(order)}
                </div>
                {!detail && retry(order)}
              </li>
            ))}
          </ul>
        </>
      )}
      {detail && (
        <Modal
          wide
          title={l('Order details', '订单详情')}
          close={
            pending
              ? undefined
              : () => {
                  setDetail(null)
                  setError(null)
                }
          }
        >
          <OrderDetails order={detail} l={l} />
          {retry(detail)}
          <div className="order-actions">
            <p className="account-note">{info}</p>
            {repeat(detail)}
          </div>
        </Modal>
      )}
    </section>
  )
}

function Profile({ l, start, onReorder }) {
  const { user, setUser } = useCustomer()
  const [password, change] = useState(false)
  const [saved, setSaved] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [error, setError] = useState(null)
  async function logout() {
    setLeaving(true)
    setError(null)
    try {
      await customerRequest('/logout', {})
      setUser(null)
    } catch (err) {
      if (err.status === 401) setUser(null)
      else setError(err)
    } finally {
      setLeaving(false)
    }
  }
  return (
    <main className="account-history">
      <aside>
        <div className="account-id">
          <strong>{user.name}</strong>
          <span>{user.email}</span>
        </div>
        <div className="account-controls">
          <button
            disabled={leaving}
            onClick={() => {
              change(true)
              setSaved(false)
            }}
          >
            <Key size={18} />
            {l('Change password', '修改密码')}
          </button>
          <button disabled={leaving} onClick={logout}>
            <SignOut size={18} />
            {l('Sign out', '退出登录')}
          </button>
        </div>
        {error && <p role="alert">{errorText(error, l)}</p>}
        {saved && <p role="status">{l('Password updated.', '密码已更新。')}</p>}
      </aside>
      <Orders {...{ l, onReorder, start }} />
      {password && (
        <Modal title={l('Change password', '修改密码')} close={() => change(false)}>
          <AuthForm
            l={l}
            change
            onSuccess={() => {
              change(false)
              setSaved(true)
            }}
          />
        </Modal>
      )}
    </main>
  )
}

export default function Account({ l, cn, toggle, home, start, onReorder }) {
  const { user, loading, error, refresh } = useCustomer()
  return (
    <div className="customer-account">
      <header>
        <div className="wrap">
          <Logo action={home} />
          <button aria-label={l('简体中文', 'English')} onClick={() => toggle(!cn)}>
            <Globe size={19} />
            {l('中文', 'EN')}
          </button>
          <button onClick={() => home()}>
            <ArrowLeft size={18} />
            {l('Home', '首页')}
          </button>
        </div>
      </header>
      {user ? (
        <Profile key={user.id} {...{ l, start, onReorder }} />
      ) : loading ? (
        <p role="status" className="account-wait">
          {l('Loading your account…', '正在加载账户…')}
        </p>
      ) : error ? (
        <Retry l={l} retry={() => refresh()} />
      ) : (
        <main className="account-access">
          <img src="/images/347.jpg" alt="" />
          <AuthForm l={l} />
        </main>
      )}
    </div>
  )
}
