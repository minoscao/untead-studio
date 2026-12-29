import React, { useState, useEffect, useRef, useMemo } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowRight,
  ArrowUpRight,
  Calculator,
  ArrowUp,
  UploadSimple,
  FolderOpen,
  UserCircle,
  Globe,
  CaretDown,
  List,
  X,
  Plus,
  Trash,
  Check,
  Plant,
  CircleNotch,
} from '@phosphor-icons/react'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/newsreader/standard.css'
import '@fontsource-variable/newsreader/standard-italic.css'
import './style.css'
import { products, productIds, templates, makeDesign, fmt, price, flavours } from './data'
import { quantities, validQty } from './commerce'
import { PublicCatalog, standard, VariantFields, useCatalog } from './PublicCatalog'
import { Artwork } from './Artwork'
import { CustomerProvider, useCustomer, orderAsset } from './customer/session'
import Account from './customer/Account'
import { LoginLinks } from './SignIn'
import { useLanguage } from './useLanguage'
import { listDrafts, deleteDraft, getDraft, saveDraft } from './storage'
import Studio from './Studio'
import { Packaging, QuickQuote, planFor } from './Catalogue'
import { Modal, IconButton, Logo } from './ui'
const slugs = ['packaging', 'templates', 'how', 'pricing', 'faq']
function Header({ l, cn, toggle, open, openQuote }) {
  const { user } = useCustomer()
  const accountLink = user ? l('My account', '我的账户') : l('Sign in', '登录')
  const [menu, setMenu] = useState('')
  const ref = useRef(null)
  useEffect(() => {
    const close = (e) => {
      if (e.key === 'Escape') ref.current?.querySelector('button[aria-expanded="true"]')?.focus()
      if (!ref.current?.contains(e.target) || e.key === 'Escape') setMenu('')
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('keydown', close)
    }
  }, [])
  // On narrow screens the menu trigger follows the links in DOM order.
  useEffect(() => {
    if (menu === 'nav') ref.current?.querySelector('.mobile-link')?.focus()
  }, [menu])
  const switchMenu = (k) => setMenu(menu === k ? '' : k)
  const links = [
    l('Packaging', '包装款式'),
    l('Templates', '设计模板'),
    l('How it works', '定制流程'),
    l('Pricing', '价格'),
    l('FAQs', '常见问题'),
  ]
  return (
    <header className="site-head" ref={ref}>
      <div className="wrap head-inner">
        <Logo />
        <nav aria-label={l('Main menu', '主菜单')} className={menu === 'nav' ? 'expanded' : ''}>
          {links.map((b, i) =>
            i === 0 ? (
              <div key={b} className="pack-nav">
                <button onClick={() => switchMenu('products')} aria-expanded={menu === 'products'}>
                  {b}
                  <CaretDown size={14} />
                </button>
                <a className="mobile-link" href="#packaging" onClick={() => setMenu('')}>
                  {b}
                </a>
                {menu === 'products' && (
                  <div className="menu products-menu">
                    {productIds.map((id) => (
                      <button
                        key={id}
                        className={'product-' + id}
                        aria-haspopup="dialog"
                        onClick={() => {
                          setMenu('')
                          openQuote(id)
                        }}
                      >
                        <img src={'/images/' + products[id].image + '.jpg'} alt="" />
                        <span>
                          {l(...products[id].title)}
                          <small>{l(...products[id].desc)}</small>
                        </span>
                      </button>
                    ))}
                    <a href="#packaging" onClick={() => setMenu('')}>
                      {l('Compare packaging', '查看全部款式')}
                      <ArrowRight />
                    </a>
                  </div>
                )}
              </div>
            ) : (
              <a key={b} href={'#' + slugs[i]} onClick={() => setMenu('')}>
                {b}
              </a>
            ),
          )}
          <button
            className="mobile-estimate"
            aria-haspopup="dialog"
            onClick={() => {
              setMenu('')
              openQuote()
            }}
          >
            <Calculator size={20} />
            {l('Quick estimate', '快速估价')}
          </button>
        </nav>
        <div className="nav-actions">
          <div className="lang">
            <button onClick={() => switchMenu('lang')} aria-expanded={menu === 'lang'}>
              <Globe size={20} />
              {cn ? '中文' : 'EN'}
              <CaretDown size={12} />
            </button>
            {menu === 'lang' && (
              <div className="menu lang-list">
                {['English', '简体中文'].map((a, i) => (
                  <button
                    key={a}
                    onClick={() => {
                      toggle(!!i)
                      setMenu('')
                    }}
                  >
                    {a}
                    {cn === !!i && <Check size={15} />}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            className="designs"
            aria-label={l('My designs', '我的设计')}
            onClick={() => {
              setMenu('')
              open()
            }}
          >
            <FolderOpen size={22} />
            <span>{l('My designs', '我的设计')}</span>
          </button>
          <div
            className="account-nav"
            onBlur={(e) => {
              if (menu === 'account' && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
                setMenu('')
            }}
          >
            <button
              className="customer-link"
              aria-expanded={menu === 'account'}
              aria-controls={menu === 'account' ? 'account-menu' : undefined}
              title={accountLink}
              aria-label={accountLink}
              onClick={() => switchMenu('account')}
            >
              <UserCircle size={23} weight={user ? 'fill' : 'regular'} />
              <span>{accountLink}</span>
              <CaretDown size={12} />
            </button>
            {menu === 'account' && <LoginLinks l={l} signedIn={!!user} />}
          </div>
          <button
            className="quick-estimate"
            aria-haspopup="dialog"
            onClick={() => {
              setMenu('')
              openQuote()
            }}
          >
            <Calculator size={19} />
            {l('Quick estimate', '快速估价')}
          </button>
          <button
            className="hamburger"
            aria-expanded={menu === 'nav'}
            aria-label={l('Menu', '菜单')}
            onClick={() => switchMenu('nav')}
          >
            {menu === 'nav' ? <X /> : <List />}
          </button>
        </div>
      </div>
    </header>
  )
}
function Library({ l, start }) {
  const [all, setAll] = useState(false)
  const items = useMemo(() => templates.map((t, i) => makeDesign(t.product, i)), [])
  return (
    <section className="template-section" id="templates">
      <div className="wrap section">
        <div className="section-head">
          <h2>{l('Start with a template', '从模板开始设计')}</h2>
          <button className="more" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? l('Show fewer', '收起') : l('All templates', '全部模板')}
            {all ? <ArrowUp /> : <ArrowRight />}
          </button>
        </div>
        <div className="gallery">
          {(all ? items : items.slice(0, 4)).map((d, i) => (
            <button key={d.id} onClick={() => start(d.product, i, 'text')}>
              <div className="sample">
                <Artwork design={d} />
              </div>
              <div className="product-name">
                {l(...templates[i].name)}
                <ArrowUpRight size={18} />
              </div>
              <span>{l(...products[d.product].title)}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
function Process({ l, start }) {
  const steps = [
    [
      l('Choose your tea and pack', '选择茶和包装'),
      l(
        'Choose a card, paper, capsule colour and tea. Each strip holds three tea capsules for hot or cold drinks. No machine needed.',
        '选定包装、纸张克重、胶囊颜色和茶味。每条三颗胶囊，冷热水都能冲泡，无需机器。',
      ),
    ],
    [
      l('Make the design yours', '设计你的品牌包装'),
      l(
        'Edit a template or upload a PDF, PNG or JPEG. Add your logo and message, then preview each side.',
        '使用模板或上传 PDF、PNG、JPEG，自由添加品牌标志和寄语，逐面预览设计。',
      ),
    ],
    [
      l('Review your quote and proof', '核对报价与印样'),
      l(
        'Submit your design with a quantity and delivery postcode. The final quote lists freight and the deposit separately.',
        '提交设计、数量与收货邮编。正式报价会单列运费和定金。',
      ),
    ],
    [
      l('Approve for production', '确认生产与发货'),
      l(
        'After artwork approval and deposit, we schedule your run. The balance is due before dispatch.',
        '确认印稿并支付定金后安排生产，发货前结清尾款。',
      ),
    ],
  ]
  return (
    <section id="how" className="wrap section how">
      <div className="process-img">
        <img loading="lazy" src="/images/201.jpg" alt={l('Custom tea packaging', '品牌胶囊茶包装')} />
      </div>
      <div>
        <h2>{l('How it works', '定制流程')}</h2>
        <ol className="steps">
          {steps.map(([title, copy]) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{copy}</p>
            </li>
          ))}
        </ol>
        <button className="btn primary" onClick={() => start()}>
          {l('Start designing', '开始设计')}
          <ArrowRight />
        </button>
      </div>
    </section>
  )
}
function Pricing({ l, start }) {
  const [choice, setChoice] = useState(productIds[0])
  const [variant, setVariant] = useState(standard)
  const catalog = useCatalog()
  const selected = { product: choice, ...variant }
  const product = products[choice]
  const gift = choice === 'gift'
  return (
    <section id="pricing" className="prices">
      <div className="wrap section">
        <h2>{l('Pricing by quantity', '批量价格参考')}</h2>
        <div className="tabs">
          {productIds.map((id) => (
            <button key={id} aria-pressed={choice === id} onClick={() => setChoice(id)}>
              {l(...products[id].title)}
            </button>
          ))}
        </div>
        <VariantFields d={variant} commit={(changes) => setVariant({ ...variant, ...changes })} l={l} paper />
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{gift ? l('Boxes', '盒数') : l('Strips', '条数')}</th>
                <th>
                  {gift ? l('Per box · 5 strips', '每盒 · 5 条') : l('Per strip · 3 capsules', '每条 · 3 颗')}
                </th>
                <th>{l('Estimated total', '预估总价')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {quantities(selected, catalog).map((n) => {
                const rate = price({ ...selected, quantity: n }, catalog, l)
                return (
                  <tr key={n}>
                    <td>{fmt(n)}</td>
                    <td colSpan={rate.row ? 1 : 2}>{rate.unit}</td>
                    {rate.row && <td>{rate.total}</td>}
                    <td>
                      <button
                        className="more"
                        aria-label={l(
                          `Select ${product.title[0]} · ${fmt(n)} ${gift ? 'boxes' : 'strips'}`,
                          `选定${product.title[1]} · ${fmt(n)} ${gift ? '盒' : '条'}`,
                        )}
                        onClick={() => start(choice, undefined, 'product', n, variant.paper, variant)}
                      >
                        <span>{l('Select', '选定')}</span>
                        <ArrowUpRight />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p>
          {l(
            'Indicative AUD prices include tea and custom printed packaging, EXW China. Freight and import charges are extra.',
            '澳元参考价含胶囊茶与定制印刷包装，按中国工厂交货价计算，运费及进口费用另计。',
          )}
        </p>
      </div>
    </section>
  )
}
function Faq({ l }) {
  const questions = [
    [
      l('How do the tea capsules work?', '怎样冲泡胶囊茶？'),
      l(
        'Peel the seal and tip one portion of freeze-dried tea into a cup. Add hot or cold water and stir. Each 90 × 40 × 10.6 mm strip holds three sealed portions in food-grade PET.',
        '撕开封膜，将一颗冻干茶倒入杯中，加热水或冷水搅拌。每条 90 × 40 × 10.6 mm，含三颗独立密封的食品级 PET 泡罩胶囊。',
      ),
    ],
    [
      l('Which flavours can I order?', '有哪些茶味？'),
      Object.values(flavours)
        .map((a) => l(...a))
        .join(l(', ', '、')) +
        l(
          '. Select one flavour per design. For a mixed order, add details in the order notes.',
          '。每款设计选择一种茶味，需要混装时请在询价备注中说明。',
        ),
    ],
    [
      l('What can I customise?', '可以定制哪些部分？'),
      l(
        'Create a printed card with your branding and choose one of five colours per strip. A bespoke foil seal is available from 20,000 strips and a custom mould from 100,000. Add these requests to your order notes for a separate quote.',
        '卡纸可设计品牌图文，每条胶囊可选五色之一。2 万条起可定制封膜，10 万条起可定制模具，请在订单备注中注明，另行报价。',
      ),
    ],
    [
      l('Which artwork files can I upload?', '可以上传哪些文件？'),
      l(
        'Use up to three PNG, JPEG or PDF originals, up to 12 MB each. Keep text inside the 3 mm safety guide. We check the dieline and bleed with you before print.',
        '支持最多 3 份 PNG、JPEG、PDF 原稿，单份上限 12 MB。文字应保留在 3 mm 安全线内，印前会再次核对刀版和出血。',
      ),
    ],
    [
      l('Can I request a sample?', '可以申请样品吗？'),
      l(
        'We post standard samples Australia-wide. Include your preferred flavours, name and Australian postal address in your request. For orders above 10,000 strips, ask about a printed sample.',
        '澳大利亚境内可邮寄标准样品，请在备注中填写茶味、姓名和澳洲邮寄地址。超过一万条可另询印刷样品。',
      ),
    ],
    [
      l('How is shipping calculated?', '如何计算运费？'),
      l(
        'Freight is quoted separately by destination and shipment size. For Melbourne and Sydney, allow roughly 4–7 days by courier, 7–12 by air or 25–35 by sea in transit, excluding production and customs.',
        '运费按目的地和货量另计。至墨尔本或悉尼，快递运输约 4 至 7 天，空运约 7 至 12 天，海运约 25 至 35 天，不含生产及清关。',
      ),
    ],
  ]
  return (
    <section className="wrap section faq" id="faq">
      <h2>{l('FAQs', '常见问题')}</h2>
      <div>
        {questions.map(([q, a]) => (
          <details key={q}>
            <summary>
              {q}
              <Plus size={20} />
            </summary>
            <p>{a}</p>
          </details>
        ))}
      </div>
    </section>
  )
}
function Home({ l, cn, toggle, start, open, plans, setPlans }) {
  const [quote, setQuote] = useState(null)
  const openQuote = (product = 'tent') => setQuote(planFor(product, plans))
  function commit(changes) {
    const next = { ...quote, ...changes }
    setQuote(next)
    // A partially typed count stays in the form until it is a valid order quantity.
    if (validQty(next.quantity)) setPlans((prev) => ({ ...prev, [next.product]: next }))
  }
  return (
    <>
      <Header {...{ l, cn, toggle, openQuote, open }} />
      {quote && (
        <QuickQuote options={quote} close={() => setQuote(null)} {...{ l, start, commit, openQuote }} />
      )}
      <main>
        <section className="hero">
          <div className="hero-visual">
            <img
              src="/images/hero.webp"
              alt={l(
                'A Lindquay House tent card with three untea’d capsules and a glass of tea',
                'Lindquay House 墨绿色桌立卡、三连胶囊与琥珀色茶汤',
              )}
              fetchPriority="high"
            />
            <button className="hero-tag" aria-haspopup="dialog" onClick={() => openQuote('tent')}>
              <span>
                <Calculator size={16} />
              </span>
              {l('Price this tent card', '桌立卡估价')}
            </button>
          </div>
          <div className="wrap hero-wrap">
            <div className="hero-copy">
              <div className="eyebrow">
                <Plant size={23} weight="light" />
                {l('Custom tea capsules', '冻干胶囊茶定制')}
              </div>
              <h1>
                {l('Your brand,', '定制你的')}
                <br />
                <em>{l('in every sip.', '品牌胶囊茶')}</em>
              </h1>
              <p>
                {l(
                  'Create custom freeze-dried tea capsules for your hotel, event or business. Pick a template or upload your own artwork.',
                  '从酒店迎宾茶到活动伴手礼，挑选一款模板，或上传设计稿，把你的品牌印上包装。',
                )}
              </p>
              <div className="hero-actions">
                <button className="btn primary" onClick={() => start()}>
                  {l('Start designing', '开始设计')}
                  <ArrowRight size={20} />
                </button>
                <button className="btn outline" onClick={() => start('tent', 0, 'uploads')}>
                  <UploadSimple size={20} />
                  {l('Upload artwork', '上传设计稿')}
                </button>
              </div>
            </div>
          </div>
        </section>
        <Packaging {...{ l, plans, openQuote }} />
        <Library {...{ l, start }} />
        <Process {...{ l, start }} />
        <Pricing {...{ l, start }} />
        <Faq l={l} />
      </main>
      <footer>
        <div className="wrap">
          <Logo />
          <span>© untea’d</span>
          <a href="#top">
            {l('Back to top', '返回顶部')}
            <ArrowUp size={16} />
          </a>
        </div>
      </footer>
    </>
  )
}
function Drafts({ l, close, resume, start }) {
  const { user } = useCustomer()
  const [items, setItems] = useState(null),
    [remove, ask] = useState('')
  const [error, fail] = useState('')
  const refresh = () =>
    listDrafts(user?.id)
      .then(setItems)
      .catch((e) => fail(e.message))
  useEffect(() => {
    refresh()
  }, [])
  return (
    <Modal title={l('My designs', '我的设计')} close={close}>
      <p className="muted">
        {l('Drafts are saved in this browser on this device.', '草稿保存在当前设备的浏览器中。')}
      </p>
      {error && <p role="alert">{error}</p>}
      {!items && !error && <CircleNotch className="spin" />}
      {items?.length === 0 && (
        <div className="empty">
          <FolderOpen size={40} weight="light" />
          <h3>{l('No saved designs yet', '暂时没有保存的设计')}</h3>
          <button className="btn primary" onClick={() => start()}>
            {l('Start designing', '开始设计')}
            <ArrowRight />
          </button>
        </div>
      )}
      <div className="drafts">
        {items?.map((d) => (
          <div key={d.id} className="draft">
            <button onClick={() => resume(d)}>
              <Artwork design={d} res={3} />
              <span>
                <strong>
                  {d.faces[0].layers.find((a) => a.text)?.text || l(...products[d.product].title)}
                </strong>
                <small>
                  {l(...products[d.product].title)} · {new Date(d.updatedAt).toLocaleDateString()}
                </small>
              </span>
            </button>
            {remove === d.id ? (
              <div>
                <button
                  className="danger"
                  onClick={async () => {
                    try {
                      await deleteDraft(d.id, user?.id)
                      await refresh()
                    } catch (e) {
                      fail(e.message)
                    }
                  }}
                >
                  {l('Delete', '删除')}
                </button>
                <button onClick={() => ask('')}>{l('Cancel', '取消')}</button>
              </div>
            ) : (
              <IconButton label={l('Delete design', '删除草稿')} action={() => ask(d.id)}>
                <Trash />
              </IconButton>
            )}
          </div>
        ))}
      </div>
    </Modal>
  )
}
const accountPage = /^\/account\/?$/.test(location.pathname)

function App() {
  const { user, loading } = useCustomer()
  const owner = user?.id
  const ownerRef = useRef()
  ownerRef.current = owner
  const { cn, setCn, l } = useLanguage()
  const [plans, setPlans] = useState({})
  const [drafts, show] = useState(false)
  const [session, open] = useState(null)
  useEffect(() => {
    document.title =
      accountPage && !session
        ? (user ? l('My orders', '我的订单') : l('Customer sign in', '客户登录')) + ' · untea’d'
        : l('untea’d — Custom tea capsules', 'untea’d — 定制品牌胶囊茶')
  }, [cn, session, user])
  const changedAccount = session?.owner && session.owner !== owner
  useEffect(() => {
    if (changedAccount) {
      open(null)
      history.replaceState(null, '', location.pathname)
    } else if (session && !session.owner && owner) {
      open({ ...session, owner })
    }
  }, [owner, session])

  useEffect(() => {
    if (loading) return
    const restore = async () => {
      const owner = ownerRef.current
      show(false)
      if (location.hash !== '#studio') {
        open(null)
        return
      }
      const state = history.state
      if (!state?.studio) {
        history.replaceState(null, '', location.pathname)
        return
      }
      let saved
      try {
        saved = await getDraft(state.studio, owner)
      } catch {
        if (history.state?.studio === state.studio) {
          history.replaceState(null, '', location.pathname)
          show(true)
        }
        return
      }
      if (owner !== ownerRef.current || history.state?.studio !== state.studio || location.hash !== '#studio')
        return

      if (saved) open({ design: saved, tab: 'product', owner })
      else if (!state.resumed) {
        const d = makeDesign(state.product, state.template ?? 0, state.template === null)
        open({
          design: {
            ...d,
            id: state.studio,
            paper: state.paper ?? d.paper,
            quantity: state.quantity,
            flavour: state.flavour ?? d.flavour,
            colour: state.colour ?? d.colour,
          },
          tab: state.tab,
          owner,
        })
      } else history.replaceState(null, '', location.pathname)
    }
    window.addEventListener('popstate', restore)
    if (!session && location.hash === '#studio') restore()
    return () => window.removeEventListener('popstate', restore)
  }, [loading])
  const resume = (design, tab = 'product', prefill) => {
    show(false)
    open({ design, tab, owner, prefill })
    history.pushState(
      {
        studio: design.id,
        product: design.product,
        template: design.template,
        quantity: design.quantity,
        paper: design.paper,
        flavour: design.flavour,
        colour: design.colour,
        resumed: !!(design.updatedAt || design.reorderOf),
        tab,
      },
      '',
      '#studio',
    )
  }
  function start(
    id = 'tent',
    index = products[id].template,
    tab = 'product',
    qty,
    paper,
    variant = plans[id],
  ) {
    const d = makeDesign(id, index, tab === 'uploads')
    d.paper = paper ?? variant?.paper ?? d.paper
    d.quantity = qty ?? variant?.quantity ?? d.quantity
    if (variant) {
      d.flavour = variant.flavour
      d.colour = variant.colour
    }
    resume(d, tab)
  }
  async function reorder(order) {
    const { restoreDesign } = await import('./reorder')
    const design = await restoreDesign(order, async (file) => {
      const response = await fetch(orderAsset(order.id, file), {
        cache: 'no-store',
        signal: AbortSignal.timeout(60000),
      })
      if (!response.ok) throw Object.assign(new Error('Artwork unavailable.'), { status: response.status })
      return response.blob()
    })
    if (!owner || owner !== ownerRef.current) return
    try {
      await saveDraft(design, owner)
    } catch {
      // A local draft is optional. The original remains available in order history.
    }
    if (owner !== ownerRef.current) return
    window.dispatchEvent(new Event('catalog-refresh'))
    const { name, email, company, postcode } = order.contact
    resume(design, 'product', { name, email, company, postcode })
  }
  return session && !changedAccount ? (
    <Studio
      key={session.design.id}
      l={l}
      cn={cn}
      toggle={() => setCn(!cn)}
      initial={session.design}
      initialTab={session.tab}
      prefill={session.prefill}
      close={() => history.back()}
    />
  ) : accountPage ? (
    <Account l={l} cn={cn} toggle={setCn} start={start} onReorder={reorder} />
  ) : (
    <div id="top">
      <Home {...{ cn, l, start, plans, setPlans, toggle: setCn, open: () => show(true) }} />
      {drafts && !loading && (
        <Drafts key={owner || 'guest'} {...{ l, close: () => show(false), start, resume }} />
      )}
    </div>
  )
}
const root = createRoot(document.getElementById('root'))
if (location.pathname.replace(/\/$/, '') === '/admin') {
  document.title = 'untea’d · 管理工作台'
  import('./admin/Admin.jsx').then(({ default: Admin }) => root.render(<Admin />))
} else
  root.render(
    <CustomerProvider>
      <PublicCatalog>
        <App />
      </PublicCatalog>
    </CustomerProvider>,
  )
