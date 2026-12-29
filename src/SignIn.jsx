import { ArrowLeft, Globe, ShieldCheck, UserCircle } from '@phosphor-icons/react'
import { Logo } from './ui'
import './customer/account.css'

export function AccountHeader({ l, cn, toggle }) {
  const home = () => location.assign('/')
  return (
    <header>
      <div className="wrap">
        <Logo action={home} />
        <button aria-label={l('简体中文', 'English')} onClick={() => toggle(!cn)}>
          <Globe size={19} />
          {l('中文', 'EN')}
        </button>
        <button onClick={home}>
          <ArrowLeft size={18} />
          {l('Home', '首页')}
        </button>
      </div>
    </header>
  )
}

// The navigation chooses a page only. Each page authenticates against its own service.
export function LoginLinks({ l, admin, signedIn = false }) {
  const menu = admin === undefined
  const customerLabel = signedIn ? l('My orders', '我的订单') : l('Customer sign in', '客户登录')
  const adminLabel = l('Admin sign in', '管理员登录')
  return (
    <div
      className={menu ? 'menu account-menu' : 'login-roles'}
      id={menu ? 'account-menu' : undefined}
      role="group"
      aria-label={l('Account type', '登录身份')}
    >
      <a href="/account" aria-current={admin === false ? 'page' : undefined} aria-label={customerLabel}>
        <UserCircle size={menu ? 24 : 20} />
        <span>
          {menu ? customerLabel : l('Customer', '客户')}
          {menu && <small>{l('Order history and reorders', '查看订单和再次下单')}</small>}
        </span>
      </a>
      <a href="/admin" aria-current={admin === true ? 'page' : undefined} aria-label={adminLabel}>
        <ShieldCheck size={menu ? 24 : 20} />
        <span>
          {menu ? adminLabel : l('Administrator', '管理员')}
          {menu && <small>{l('Pricing and stock · Invite only', '定价与库存 · 仅限受邀人员')}</small>}
        </span>
      </a>
    </div>
  )
}

export function SignInPanel({ l, admin = false, children }) {
  return (
    <main className={admin ? 'account-access ops-login' : 'account-access'}>
      <img src={admin ? '/images/hero.webp' : '/images/347.jpg'} alt="" />
      <div className="login-panel">
        <LoginLinks l={l} admin={admin} />
        {children}
      </div>
    </main>
  )
}
