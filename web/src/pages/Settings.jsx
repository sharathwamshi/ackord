import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { patch, post } from '../api'
import { useApp } from '../store'
import { Avatar, Field, Modal, Tabs } from '../components/ui'

const COLORS = ['#4F46E5', '#0EA5E9', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899', '#14B8A6', '#F97316', '#334155']

function PasswordInput({ label, value, onChange, visible, onToggle, hint }) {
  const inputId = `settings-${label.toLowerCase().replace(/\s+/g, '-')}`
  return (
    <div className="field">
      <label className="field-label" htmlFor={inputId}>{label}</label>
      <span className="password-field">
        <input id={inputId} type={visible ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} />
        <button type="button" className="password-visibility" aria-label={`${visible ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
          aria-pressed={visible} onClick={onToggle}>
          {visible ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </span>
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  )
}

export default function SettingsModal({ onClose }) {
  const { user, updateUser, toast } = useApp()
  const [tab, setTab] = useState('profile')
  const [f, setF] = useState({ name: user.name, title: user.title || '', phone: user.phone || '', status_message: user.status_message || '', avatar_color: user.avatar_color })
  const [pw, setPw] = useState({ current: '', new: '', confirm: '' })
  const [showPw, setShowPw] = useState({ current: false, new: false, confirm: false })
  const save = async () => {
    try { updateUser(await patch('/api/auth/me', f)); toast('Profile saved.') } catch (e) { toast(e.message, 'error') }
  }
  const changePw = async () => {
    if (pw.new !== pw.confirm) { toast('New password and confirmation do not match.', 'error'); return }
    try {
      await post('/api/auth/change-password', { current: pw.current, new: pw.new })
      setPw({ current: '', new: '', confirm: '' })
      setShowPw({ current: false, new: false, confirm: false })
      toast('Password changed.')
    } catch (e) { toast(e.message, 'error') }
  }
  return (
    <Modal title="Settings" onClose={onClose} width={560}>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'profile', label: 'Profile' }, { value: 'security', label: 'Password' }]} />
      {tab === 'profile' && (
        <div className="stack">
          <div className="row gap"><Avatar user={{ ...f, id: null, presence: 'offline' }} size={56} />
            <div className="color-row">{COLORS.map((c) => <button key={c} className={`swatch ${f.avatar_color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setF({ ...f, avatar_color: c })} aria-label="Avatar colour" />)}</div>
          </div>
          <Field label="Full name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Job title"><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Product Manager" /></Field>
          <Field label="Phone"><input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="Status message" hint="Shown next to your name, e.g. “On leave until Monday”"><input value={f.status_message} onChange={(e) => setF({ ...f, status_message: e.target.value })} /></Field>
          <button className="btn primary" onClick={save}>Save profile</button>
        </div>
      )}
      {tab === 'security' && (
        <div className="stack">
          <PasswordInput label="Current password" value={pw.current} onChange={(current) => setPw({ ...pw, current })}
            visible={showPw.current} onToggle={() => setShowPw({ ...showPw, current: !showPw.current })} />
          <PasswordInput label="New password" value={pw.new} onChange={(next) => setPw({ ...pw, new: next })}
            visible={showPw.new} onToggle={() => setShowPw({ ...showPw, new: !showPw.new })} hint="At least 8 characters" />
          <PasswordInput label="Confirm password" value={pw.confirm} onChange={(confirm) => setPw({ ...pw, confirm })}
            visible={showPw.confirm} onToggle={() => setShowPw({ ...showPw, confirm: !showPw.confirm })} hint="Enter your new password again" />
          {pw.confirm && pw.new !== pw.confirm && <p className="form-error">Passwords do not match.</p>}
          <button className="btn primary" disabled={!pw.current || pw.new.length < 8 || !pw.confirm || pw.new !== pw.confirm} onClick={changePw}>Change password</button>
        </div>
      )}
    </Modal>
  )
}
