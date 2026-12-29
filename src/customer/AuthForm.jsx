import { useState } from 'react'
import { ArrowRight, Eye, EyeSlash } from '@phosphor-icons/react'
import { customerRequest, useCustomer } from './session'
import './account.css'

export function errorText(error, l) {
  switch (error?.code) {
    case 'invalid_email':
      return l('Enter a valid email address.', '请输入有效的电子邮箱。')
    case 'invalid_name':
      return l('Enter your name, up to 100 characters.', '请填写姓名，最多 100 个字符。')
    case 'invalid_password':
      return l('Choose a password with 12 to 128 characters.', '密码长度应为 12 到 128 个字符。')
    case 'invalid_current_password':
      return l('Your current password is incorrect.', '当前密码错误，请重新输入。')
    case 'same_password':
      return l('Choose a different new password.', '新密码不能与当前密码相同。')
    case 'unauthorized':
      return l('Sign in again to continue.', '登录已过期，请重新登录。')
  }
  if (error?.status === 429)
    return l('Too many attempts. Please try again later.', '尝试次数过多，请稍后再试。')
  if (error?.status === 409)
    return l('This email is already registered. Sign in instead.', '此邮箱已注册，请直接登录。')
  if (error?.status === 401)
    return l('Check your email address and password.', '邮箱或密码有误，请重新输入。')
  if (error?.status === 400) return l('Check your details and try again.', '请检查输入的信息后重试。')
  return l('Could not connect. Please try again.', '暂时无法连接，请稍后重试。')
}

function Password({ l, label, name = 'password', fresh }) {
  const [visible, setVisible] = useState(false)
  return (
    <div>
      <label htmlFor={'customer-' + name}>{label}</label>
      <div className="account-secret">
        <input
          id={'customer-' + name}
          name={name}
          required
          type={visible ? 'text' : 'password'}
          autoComplete={fresh ? 'new-password' : 'current-password'}
          minLength={fresh ? 12 : undefined}
          maxLength={128}
          aria-describedby={fresh ? 'password-rules' : undefined}
        />
        <button
          type="button"
          onClick={() => setVisible(!visible)}
          aria-label={visible ? l('Hide password', '隐藏密码') : l('Show password', '显示密码')}
        >
          {visible ? <EyeSlash size={20} /> : <Eye size={20} />}
        </button>
      </div>
      {fresh && (
        <small id="password-rules">{l('Use 12 to 128 characters.', '使用 12 到 128 个字符。')}</small>
      )}
    </div>
  )
}

// Use the same sign-in flow at checkout and in the customer area.
export function AuthForm({ l, onSuccess, change = false }) {
  const { setUser } = useCustomer()
  const [join, setJoin] = useState(false)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const title = change
    ? l('Save password', '保存新密码')
    : join
      ? l('Create account', '注册账户')
      : l('Sign in', '登录')
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const body = Object.fromEntries(new FormData(event.currentTarget))
    if (body.email) body.email = body.email.trim()
    if (body.name) body.name = body.name.trim()
    setBusy(true)
    setError(null)
    try {
      const { user } = await customerRequest(change ? '/password' : join ? '/register' : '/login', body)
      setUser(user)
      onSuccess?.(user)
    } catch (err) {
      if (err.code === 'unauthorized') setUser(null)
      setError(err)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="account-form" onSubmit={submit} aria-busy={busy}>
      {!change && (
        <div className="account-intro">
          <h2>{join ? l('Create customer account', '注册客户账户') : l('Customer sign in', '客户登录')}</h2>
          <p>
            {join
              ? l(
                  'Keep your orders in one place and reuse your artwork next time.',
                  '保存订单记录，下次可直接复用设计稿。',
                )
              : l(
                  'Sign in to view past orders and reorder your designs.',
                  '登录后可查看历史订单，使用原设计再次下单。',
                )}
          </p>
        </div>
      )}
      <fieldset disabled={busy}>
        {join && (
          <label>
            {l('Full name', '姓名')}
            <input name="name" autoComplete="name" required pattern=".*\S.*" maxLength={100} />
          </label>
        )}
        {!change && (
          <label>
            {l('Email address', '电子邮箱')}
            <input name="email" type="email" autoComplete="username" required maxLength={254} />
          </label>
        )}
        {change && <Password l={l} name="currentPassword" label={l('Current password', '当前密码')} />}
        <Password
          key={join ? 'join' : 'sign-in'}
          l={l}
          fresh={change || join}
          label={change ? l('New password', '新密码') : l('Password', '密码')}
        />
        {error && <p role="alert">{errorText(error, l)}</p>}
        <button className="btn primary" type="submit">
          {busy ? l('Please wait…', '请稍候…') : title} <ArrowRight size={18} />
        </button>
      </fieldset>
      {!change && (
        <p className="account-switch">
          {join ? l('Already have an account?', '已有账户？') : l('New to untea’d?', '还没有账户？')}{' '}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setJoin(!join)
              setError(null)
            }}
          >
            {join ? l('Sign in', '登录') : l('Create account', '注册账户')}
          </button>
        </p>
      )}
    </form>
  )
}
