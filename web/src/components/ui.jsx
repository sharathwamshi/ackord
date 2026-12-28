import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Search, Check } from 'lucide-react'
import { initials, PRESENCE } from '../util'
import { useApp } from '../store'

export function Avatar({ user, size = 32, showPresence = false }) {
  const { people } = useApp()
  if (!user) return null
  const live = (user.id && people[user.id]) || user
  const pres = PRESENCE[live.presence] || PRESENCE.offline
  return (
    <span className="avatar" style={{ width: size, height: size, background: live.avatar_color || '#6366F1', fontSize: size * 0.38 }}
      title={live.name}>
      {initials(live.name)}
      {showPresence && <i className="presence-dot" style={{ background: pres.color }} title={pres.label} />}
    </span>
  )
}

export function Modal({ title, onClose, children, footer, width = 520 }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: width }} role="dialog" aria-label={title}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  )
}

export function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  )
}

export function Toasts() {
  const { toasts } = useApp()
  return (
    <div className="toasts">
      {toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}
    </div>
  )
}

export function Empty({ icon: Icon, title, text, action }) {
  return (
    <div className="empty">
      {Icon && <div className="empty-icon"><Icon size={28} /></div>}
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  )
}

export function Spinner({ label }) {
  return <div className="spinner-wrap"><span className="spinner" />{label && <span>{label}</span>}</div>
}

export function Menu({ trigger, children, align = 'right', portal = false }) {
  const [open, setOpen] = useState(false)
  const [portalStyle, setPortalStyle] = useState(null)
  const ref = useRef(null)
  const triggerRef = useRef(null)
  const menuRef = useRef(null)
  useEffect(() => {
    if (!open) return
    const h = (e) => {
      if (!ref.current?.contains(e.target) && !menuRef.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])
  useLayoutEffect(() => {
    if (!open || !portal || !triggerRef.current || !menuRef.current) return
    const anchor = triggerRef.current.getBoundingClientRect()
    const menu = menuRef.current.getBoundingClientRect()
    const gap = 6
    const edge = 8
    const below = window.innerHeight - anchor.bottom
    const above = anchor.top
    const top = below >= menu.height + gap || below >= above
      ? anchor.bottom + gap
      : anchor.top - menu.height - gap
    const left = align.includes('left') ? anchor.left : anchor.right - menu.width
    setPortalStyle({
      position: 'fixed',
      top: Math.max(edge, Math.min(top, window.innerHeight - menu.height - edge)),
      left: Math.max(edge, Math.min(left, window.innerWidth - menu.width - edge)),
      right: 'auto',
      bottom: 'auto',
      visibility: 'visible',
    })
  }, [open, portal, align])
  useEffect(() => {
    if (!open || !portal) return
    const close = () => setOpen(false)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [open, portal])
  const menu = open && (
    <div ref={menuRef} className={`menu ${align}${portal ? ' portal' : ''}`}
      style={portal ? (portalStyle || { position: 'fixed', top: 0, left: 0, right: 'auto', bottom: 'auto', visibility: 'hidden' }) : undefined}
      onClick={() => setOpen(false)}>
      {children}
    </div>
  )
  return (
    <div className="menu-wrap" ref={ref}>
      <span ref={triggerRef} onClick={() => {
        setPortalStyle(null)
        setOpen((o) => !o)
      }}>{trigger}</span>
      {portal && menu ? createPortal(menu, document.body) : menu}
    </div>
  )
}

export function PeoplePicker({ selected, onChange, exclude = [], placeholder = 'Type a name', showSelectAll = false }) {
  const { people } = useApp()
  const [q, setQ] = useState('')
  const list = Object.values(people)
    .filter((p) => !exclude.includes(p.id))
    .filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase()) || (p.email || '').toLowerCase().includes(q.toLowerCase()))
    .slice(0, 50)
  const toggle = (id) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id])
  const visibleIds = list.map((p) => p.id)
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.includes(id))
  const toggleVisible = (checked) => onChange(checked
    ? [...new Set([...selected, ...visibleIds])]
    : selected.filter((id) => !visibleIds.includes(id)))
  return (
    <div className="picker">
      {selected.length > 0 && (
        <div className="chips">
          {selected.map((id) => people[id] && (
            <span key={id} className="chip"><Avatar user={people[id]} size={20} />{people[id].name}
              <button onClick={() => toggle(id)} aria-label="Remove"><X size={12} /></button></span>
          ))}
        </div>
      )}
      <div className="search-input"><Search size={16} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} autoFocus /></div>
      {showSelectAll && (
        <label className="picker-select-all">
          <input type="checkbox" checked={allVisibleSelected} disabled={!visibleIds.length}
            onChange={(e) => toggleVisible(e.target.checked)} />
          <span>Select all</span>
        </label>
      )}
      <div className="picker-list">
        {list.map((p) => (
          <button key={p.id} type="button" className={`picker-row ${selected.includes(p.id) ? 'on' : ''}`} onClick={() => toggle(p.id)}>
            <Avatar user={p} size={30} showPresence />
            <span className="grow"><b>{p.name}</b><small>{p.title || p.email}</small></span>
            {selected.includes(p.id) && <Check size={16} className="brand-text" />}
          </button>
        ))}
        {list.length === 0 && <div className="muted pad">No one found.</div>}
      </div>
    </div>
  )
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs">
      {tabs.map((t) => (
        <button key={t.value} className={value === t.value ? 'active' : ''} onClick={() => onChange(t.value)}>{t.label}</button>
      ))}
    </div>
  )
}

export function Toggle({ checked, onChange, label }) {
  return (
    <label className="toggle-row">
      <span>{label}</span>
      <button type="button" role="switch" aria-checked={checked} className={`switch ${checked ? 'on' : ''}`} onClick={() => onChange(!checked)}><i /></button>
    </label>
  )
}
