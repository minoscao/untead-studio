import { useEffect, useRef } from 'react'
import { X } from '@phosphor-icons/react'
export function Logo({ action }) {
  const brand = <img className="logo" src="/images/logo.png" alt="untea’d" />
  return action ? (
    <button className="brand" onClick={action}>
      {brand}
    </button>
  ) : (
    <a className="brand" href="#top">
      {brand}
    </a>
  )
}
export function IconButton({ label, action, children, ...props }) {
  return (
    <button type="button" className="icon-btn" title={label} aria-label={label} onClick={action} {...props}>
      {children}
    </button>
  )
}
export function Modal({ title, children, close, wide = false }) {
  const ref = useRef()
  useEffect(() => {
    const el = ref.current
    el.showModal()
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      el.close()
      document.body.style.overflow = before
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : ''}
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget && close) close()
      }}
      onCancel={(e) => {
        e.stopPropagation()
        e.preventDefault()
        close?.()
      }}
    >
      <div className="modal-inner">
        <div className="modal-head">
          <h3>{title}</h3>
          {close && (
            <IconButton label={document.documentElement.lang === 'zh-CN' ? '关闭' : 'Close'} action={close}>
              <X />
            </IconButton>
          )}
        </div>
        {children}
      </div>
    </dialog>
  )
}
