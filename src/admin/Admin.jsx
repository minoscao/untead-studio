import { useState, useEffect, useRef } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  ArrowClockwise,
  Copy,
  Check,
  Key,
  LockKey,
  Package,
  SidebarSimple,
  SignOut,
  Tag,
  UserPlus,
  UsersThree,
  WarningCircle,
  X,
} from '@phosphor-icons/react'
import { SkuEditor, Inventory } from './CatalogEditor'
import { AccountHeader, SignInPanel } from '../SignIn'
import { useLanguage } from '../useLanguage'
import './admin.css'

// Invitation links are one-use. Consume only after the recipient confirms, never on a page view.
const initialInvite = new URLSearchParams(location.hash.slice(1)).get('invite')
if (initialInvite) history.replaceState(null, '', location.pathname)

async function request(action, body) {
  const response = await fetch('/api/admin' + (action ? '/' + action : ''), {
    credentials: 'same-origin',
    cache: 'no-store',
    ...(action && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || (!result?.user && action !== 'logout')) {
    throw Object.assign(new Error(result?.error || '服务暂时不可用，请稍后重试。'), {
      status: response.status,
    })
  }
  return result
}

function CopyBox({ label, value }) {
  const field = useRef(null)
  const [message, setMessage] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setMessage('已复制')
    } catch {
      field.current.focus()
      field.current.select()
      setMessage('内容已选中，请手动复制')
    }
  }
  return (
    <div className="ops-copy">
      <label>
        {label}
        <textarea ref={field} rows={3} readOnly value={value} onFocus={(e) => e.target.select()} />
      </label>
      <div className="ops-row">
        <button className="ops-btn" type="button" onClick={copy}>
          <Copy />
          复制{label}
        </button>
        <span role="status">{message}</span>
      </div>
    </div>
  )
}

function AdminLogin({ busy, message, run }) {
  const [key, setKey] = useState('')
  const { cn, setCn, l } = useLanguage('zh')
  const title = l('Admin sign in', '管理员登录')
  useEffect(() => {
    document.title = title + ' · untea’d'
  }, [title])
  const englishError =
    message?.status === 401
      ? 'Check your administrator access key.'
      : message?.status === 429
        ? 'Too many attempts. Please try again later.'
        : 'We couldn’t reach the admin service. Please try again.'
  return (
    <div className="customer-account">
      <AccountHeader l={l} cn={cn} toggle={setCn} />
      <SignInPanel l={l} admin>
        <form
          className="account-form"
          aria-busy={busy}
          onSubmit={(e) => {
            e.preventDefault()
            if (key.trim()) run('login', { key: key.trim() })
          }}
        >
          <div className="account-intro">
            <h2>{title}</h2>
            <p>
              {l(
                'Invited administrators use a personal access key to manage pricing and stock.',
                '仅限受邀管理员使用个人密钥登录，管理商品定价和库存。',
              )}
            </p>
          </div>
          <fieldset disabled={busy}>
            <label>
              {l('Admin access key', '管理员登录密钥')}
              <input
                type="password"
                name="adminKey"
                autoComplete="section-admin current-password"
                required
                value={key}
                onChange={(e) => setKey(e.target.value)}
              />
            </label>
            {message?.error && <p role="alert">{l(englishError, message.text)}</p>}
            <button type="submit" disabled={!key.trim()} className="btn primary">
              <Key size={18} />
              {busy ? l('Signing in…', '登录中…') : l('Open admin workspace', '登录工作台')}
            </button>
          </fieldset>
        </form>
      </SignInPanel>
    </div>
  )
}

function Invitation({ busy, notice, token, run, onCancel, accessKey, onSaved }) {
  return (
    <main className="ops-invite-page">
      <section>
        <a href="/">
          <img src="/images/logo.png" alt="untea’d" />
        </a>
        <h1>{accessKey ? '保存登录密钥' : '接受管理员邀请'}</h1>
        {accessKey ? (
          <>
            <p>已开通管理员权限。登录密钥只显示一次，请存入密码管理器，下次登录时使用。</p>
            <CopyBox label="登录密钥" value={accessKey} />
            <button className="ops-btn ops-primary" type="button" onClick={onSaved}>
              已保存，进入工作台 <ArrowRight />
            </button>
          </>
        ) : (
          <>
            <p>受邀管理员可以修改商品售价、库存与成本。确认后将使用本次邀请登录，链接随即失效。</p>
            {notice}
            <button className="ops-btn ops-primary" disabled={busy} onClick={() => run('accept', { token })}>
              接受邀请 <ArrowRight />
            </button>
            <button className="ops-link" disabled={busy} onClick={onCancel}>
              改用密钥登录
            </button>
          </>
        )}
        <a href="/" className="ops-link">
          返回定制网站 <ArrowUpRight />
        </a>
      </section>
      <div className="ops-photo" aria-hidden="true" />
    </main>
  )
}

function Team({ data, busy, run, inviteLink, hideLink }) {
  const [name, setName] = useState('')
  const states = { pending: '待接受', expired: '已过期', active: '已加入' }
  async function invite(e) {
    e.preventDefault()
    if (await run('invite', { name: name.trim() })) setName('')
  }
  return (
    <>
      <section className="ops-paper">
        <h2>邀请管理员</h2>
        <p>管理员可维护售价、库存和内部成本。只有所有者可以邀请成员和撤销权限。</p>
        {inviteLink ? (
          <>
            <CopyBox key={inviteLink} value={inviteLink} label="邀请链接" />
            <p>链接 48 小时内有效，仅能使用一次。请单独发给受邀人，关闭后无法重新查看。</p>
            <button type="button" className="ops-link" onClick={hideLink}>
              关闭链接
            </button>
          </>
        ) : (
          <form onSubmit={invite} className="ops-invite">
            <label>
              受邀人姓名
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={64}
                autoComplete="off"
              />
            </label>
            <button type="submit" className="ops-btn ops-primary" disabled={busy || !name.trim()}>
              <UserPlus />
              生成邀请链接
            </button>
          </form>
        )}
      </section>
      <section className="ops-paper">
        <h2>团队成员</h2>
        <div className="ops-person">
          <b>{data.user.name}</b>
          <span>当前账号</span>
        </div>
        {data.members
          ?.filter((user) => user.id !== data.user.id)
          .map(({ id, name, status, createdAt, expiresAt }) => {
            const active = status === 'active'
            const label = active ? '撤销权限' : '取消邀请'
            const stamp = active ? createdAt : expiresAt
            return (
              <div key={id} className="ops-person">
                <div>
                  <b>{name}</b>
                  {!!stamp && (
                    <p>
                      {active ? '创建于 ' : '到期时间 '}
                      {new Date(stamp).toLocaleString('zh-CN')}
                    </p>
                  )}
                </div>
                <span>{states[status]}</span>
                <button
                  className="ops-link ops-danger"
                  disabled={busy}
                  onClick={() => {
                    if (confirm('确认对「' + name + '」' + label + '？此操作立即生效。'))
                      run('revoke', { id })
                  }}
                >
                  {label}
                </button>
              </div>
            )
          })}
      </section>
    </>
  )
}

const views = {
  pricing: [Tag, 'SKU 定价', SkuEditor],
  inventory: [Package, '库存与成本', Inventory],
  team: [UsersThree, '管理员', Team],
}

export default function Admin() {
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(!initialInvite)
  const [token, setToken] = useState(initialInvite)
  const [accessKey, setAccessKey] = useState('')
  const [inviteLink, setInviteLink] = useState('')
  const [message, setMessage] = useState(null)
  const [section, setSection] = useState('pricing')
  const [collapsed, setCollapsed] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [generation, setGeneration] = useState(0)
  const [Icon, title, View] = views[section]
  const owner = data?.user.role === 'owner'
  const unsaved = dirty || accessKey || inviteLink
  const canLeave = () =>
    !unsaved || confirm(dirty ? '尚有未保存的修改，确定放弃？' : '离开后将无法再查看此链接，确定离开？')

  async function run(action = '', body = {}) {
    if (busy) return false
    setMessage(null)
    setBusy(true)
    try {
      const result = await request(action, body)
      if (action === 'logout') {
        setData(null)
        setSection('pricing')
      } else {
        const { inviteToken, accessKey: newKey, ...next } = result
        setData(next)
        setAccessKey(newKey || '')
        setToken(null)
        setInviteLink(inviteToken ? location.origin + '/admin#invite=' + encodeURIComponent(inviteToken) : '')
        if (!action) setGeneration((n) => n + 1)
        if (action === 'save') setMessage({ text: '已保存修改' })
        if (action === 'revoke') setMessage({ text: '已移除该成员' })
      }
      setDirty(false)
      if (action === 'logout') setInviteLink('')
      return true
    } catch (error) {
      const status = error.status
      if (status === 401 && data) {
        setData(null)
        setSection('pricing')
        setInviteLink('')
        setDirty(false)
      }
      if (status !== 401 || action || data) {
        setMessage({
          error: true,
          status,
          conflict: status === 409 && action === 'save',
          text: status ? error.message : '连接失败，请检查网络后重试。',
        })
      }
      return false
    } finally {
      setLoading(false)
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!initialInvite) run()
  }, [])
  useEffect(() => {
    if (data || token) {
      document.documentElement.lang = 'zh-CN'
      document.title = '管理工作台 · untea’d'
    }
  }, [data, token])
  useEffect(() => {
    if (dirty) setMessage((current) => (current?.error ? current : null))
  }, [dirty])
  useEffect(() => {
    if (!message || message.error) return
    const id = setTimeout(() => setMessage(null), 3500)
    return () => clearTimeout(id)
  }, [message])
  useEffect(() => {
    if (!unsaved) return
    function warn(e) {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])

  const notice = message && (
    <div
      className={'ops-notice' + (message.error ? ' ops-error' : '')}
      role={message.error ? 'alert' : 'status'}
    >
      {message.error ? <WarningCircle /> : <Check />}
      <span>{message.text}</span>
      {message.conflict ? (
        <button className="ops-link" onClick={() => canLeave() && run()}>
          重新加载
        </button>
      ) : (
        <button type="button" className="ops-icon" aria-label="关闭提示" onClick={() => setMessage(null)}>
          <X />
        </button>
      )}
    </div>
  )
  if (loading)
    return (
      <div className="ops ops-loading" role="status">
        正在验证访问权限…
      </div>
    )
  if (!data && !token && !accessKey) return <AdminLogin {...{ busy, message, run }} />
  if (!data || accessKey)
    return (
      <div className="ops">
        <Invitation
          {...{ busy, token, accessKey, notice, run }}
          onCancel={() => {
            setToken(null)
            setMessage(null)
          }}
          onSaved={() => setAccessKey('')}
        />
      </div>
    )

  return (
    <div className={'ops ops-shell' + (collapsed ? ' ops-small' : '')}>
      <aside className="ops-side">
        <div className="ops-side-head">
          <img src="/images/logo.png" alt="untea’d" />
          <button
            className="ops-icon"
            aria-label={collapsed ? '展开导航' : '收起导航'}
            onClick={() => setCollapsed(!collapsed)}
          >
            <SidebarSimple />
          </button>
        </div>
        <nav aria-label="管理工作台">
          {Object.entries(views)
            .filter(([id]) => owner || id !== 'team')
            .map(([id, [Symbol, name]]) => (
              <button
                key={id}
                aria-label={name}
                title={name}
                aria-current={section === id ? 'page' : undefined}
                disabled={busy}
                onClick={() => {
                  if (section === id || !canLeave()) return
                  setSection(id)
                  setDirty(false)
                  setMessage(null)
                  setInviteLink('')
                  window.scrollTo(0, 0)
                }}
              >
                <Symbol />
                <span>{name}</span>
              </button>
            ))}
        </nav>
        <div className="ops-identity">
          <div>
            <LockKey />
            <b>{data.user.name}</b>
          </div>
          {!owner && <small>管理员</small>}
        </div>
      </aside>
      <main className="ops-body">
        <div className="ops-top">
          <span>管理工作台</span>
          <a href="/" target="_blank" rel="noopener noreferrer">
            查看网站 <ArrowUpRight />
          </a>
          <button disabled={busy} onClick={() => canLeave() && run('logout')}>
            <SignOut />
            退出
          </button>
        </div>
        <div className="ops-content">
          <div className="ops-title">
            <h1>
              <Icon weight="duotone" />
              {title}
            </h1>
            <button className="ops-link" disabled={busy} onClick={() => canLeave() && run()}>
              <ArrowClockwise />
              刷新数据
            </button>
          </div>
          {notice}
          <View
            key={generation}
            {...{ data, busy, run, setDirty, inviteLink }}
            hideLink={() => setInviteLink('')}
            save={(changes) => run('save', { revision: data.revision, ...changes })}
          />
        </div>
      </main>
    </div>
  )
}
