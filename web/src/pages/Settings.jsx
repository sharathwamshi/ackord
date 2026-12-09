import { useState } from 'react'
import { patch, post } from '../api'
import { useApp } from '../store'
import { Avatar, Field, Modal, Tabs } from '../components/ui'

const COLORS = ['#4F46E5', '#0EA5E9', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6', '#EC4899', '#14B8A6', '#F97316', '#334155']

export default function SettingsModal({ onClose }) {
  const { user, updateUser, toast } = useApp()
  const [tab, setTab] = useState('profile')
  const [f, setF] = useState({ name: user.name, title: user.title || '', phone: user.phone || '', status_message: user.status_message || '', avatar_color: user.avatar_color })
  const [pw, setPw] = useState({ current: '', new: '' })
  const [perm, setPerm] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'unsupported')
  const save = async () => {
    try { updateUser(await patch('/api/auth/me', f)); toast('Profile saved.') } catch (e) { toast(e.message, 'error') }
  }
  const changePw = async () => {
    try { await post('/api/auth/change-password', pw); setPw({ current: '', new: '' }); toast('Password changed.') } catch (e) { toast(e.message, 'error') }
  }
  return (
    <Modal title="Settings" onClose={onClose} width={560}>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'profile', label: 'Profile' }, { value: 'security', label: 'Password' }, { value: 'notifications', label: 'Notifications' }]} />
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
          <Field label="Current password"><input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>
          <Field label="New password" hint="At least 8 characters"><input type="password" value={pw.new} onChange={(e) => setPw({ ...pw, new: e.target.value })} /></Field>
          <button className="btn primary" disabled={!pw.current || pw.new.length < 8} onClick={changePw}>Change password</button>
        </div>
      )}
      {tab === 'notifications' && (
        <div className="stack">
          <p>Desktop notifications: <b>{{ granted: 'On', denied: 'Blocked in your browser settings', default: 'Not set', unsupported: 'Not supported' }[perm]}</b></p>
          {perm === 'default' && <button className="btn primary" onClick={() => Notification.requestPermission().then(setPerm)}>Turn on desktop notifications</button>}
          <p className="muted small">Set your status to “Do not disturb” to pause notifications. To mute a single chat or channel, use its ••• menu.</p>
        </div>
      )}
    </Modal>
  )
}
