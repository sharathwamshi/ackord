import { useEffect, useRef, useState } from 'react'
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

export function Menu({ trigger, children, align = 'right' }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const openWithKeyboard = (event) => {
    if (open || !['Enter', ' ', 'ArrowDown'].includes(event.key)) return
    event.preventDefault()
    setOpen(true)
  }
  useEffect(() => {
    if (!open) return
    ref.current?.querySelector('.menu button, .menu [href], .menu [tabindex="0"]')?.focus()
    const h = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false)
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])
  const closeWithKeyboard = (event) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    setOpen(false)
    ref.current?.querySelector('.menu-wrap > span button, .menu-wrap > span [role="button"]')?.focus()
  }
  return (
    <div className="menu-wrap" ref={ref}>
      <span onClick={() => setOpen((o) => !o)} onKeyDown={openWithKeyboard}>{trigger}</span>
      {open && <div className={`menu ${align}`} onClick={() => setOpen(false)} onKeyDown={closeWithKeyboard}>{children}</div>}
    </div>
  )
}

export function PeoplePicker({ selected, onChange, exclude = [], placeholder = 'Type a name' }) {
  const { people } = useApp()
  const [q, setQ] = useState('')
  const list = Object.values(people)
    .filter((p) => !exclude.includes(p.id))
    .filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase()) || (p.email || '').toLowerCase().includes(q.toLowerCase()))
    .slice(0, 50)
  const toggle = (id) => onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id])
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
