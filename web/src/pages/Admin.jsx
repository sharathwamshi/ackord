import { useCallback, useEffect, useState } from 'react'
import { Users, MessageSquare, Video, HardDrive, Copy, MoreHorizontal, UserPlus, CheckCircle2, XCircle, Wifi, Mail, Send } from 'lucide-react'
import { del, get, patch, post } from '../api'
import { useApp } from '../store'
import { bytes, timeFull, timeShort, copyText } from '../util'
import { Avatar, Field, Menu, Modal, Spinner, Tabs, Toggle } from '../components/ui'

function Stat({ icon: Icon, label, value }) {
  return <div className="stat"><Icon size={20} className="brand-text" /><b>{value}</b><small>{label}</small></div>
}

function Overview() {
  const [o, setO] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => { get('/api/admin/overview').then(setO).catch((e) => setError(e.message)) }, [])
  if (error) return <div className="form-error" role="alert">{error}</div>
  if (!o) return <Spinner />
  const Check = ({ ok, label, hint }) => <div className="check-row">{ok ? <CheckCircle2 size={18} className="ok" /> : <XCircle size={18} className="bad" />}<b>{label}</b><small className="muted">{ok ? 'Connected' : hint}</small></div>
  return (
    <div className="stack">
      <div className="stats">
        <Stat icon={Users} label="Active people" value={o.users} />
        <Stat icon={Wifi} label="Online now" value={o.online} />
        <Stat icon={Users} label="Teams" value={o.teams} />
        <Stat icon={MessageSquare} label="Messages (30 days)" value={o.messages_30d} />
        <Stat icon={Video} label="Meetings and calls (30 days)" value={o.meetings_30d} />
        <Stat icon={HardDrive} label="File storage" value={bytes(o.storage_bytes)} />
      </div>
      <div className="card">
        <h4>Services</h4>
        <Check ok={o.rtc_configured} label="Meetings and calls" hint="Add LIVEKIT settings to the server .env file" />
        <Check ok={o.ai_configured} label="AI assistant" hint="Add ANTHROPIC_API_KEY to the server .env file" />
        <Check ok={o.email_configured} label="Email invitations" hint="Configure SMTP in Admin settings or set server SMTP_* values (invite links still work)" />
      </div>
    </div>
  )
}

function LinkField({ value }) {
  return <input className="link-field" readOnly value={value} onFocus={(e) => e.target.select()} onClick={(e) => e.target.select()} aria-label="Invite link" />
}

function People() {
  const { user, toast } = useApp()
  const [d, setD] = useState(null)
  const [invite, setInvite] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [q, setQ] = useState('')
  const [temp, setTemp] = useState(null)
  const load = useCallback(() => get('/api/admin/users').then(setD), [])
  useEffect(() => { load() }, [load])
  const upd = async (u, body) => {
    try { const r = await patch(`/api/admin/users/${u.id}`, body); if (r.temp_password) setTemp({ name: u.name, email: u.email, pw: r.temp_password }); load() } catch (e) { toast(e.message, 'error') }
  }
  if (!d) return <Spinner />
  const rows = d.users.filter((u) => !q || u.name.toLowerCase().includes(q.toLowerCase()) || u.email.includes(q.toLowerCase()))
  return (
    <div className="stack">
      <div className="row between">
        <input className="search-box" placeholder="Search people" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="row gap-sm">
          <button className="btn" onClick={() => setInvite(true)}>Invite by link</button>
          <button className="btn primary" onClick={() => setAddOpen(true)}><UserPlus size={16} /> Add person</button>
        </div>
      </div>
      {d.invites.length > 0 && (
        <div className="card">
          <h4>Pending invites ({d.invites.length})</h4>
          {d.invites.map((i) => (
            <div key={i.id} className="table-row">
              <span className="grow"><span>{i.email} <small className="tag">{i.role}</small></span><LinkField value={i.link} /></span>
              <button className="btn sm" onClick={() => { copyText(i.link).then((ok) => toast(ok ? 'Invite link copied. Send it to them on WhatsApp or email.' : 'Couldn\u2019t copy automatically \u2014 select the text and press Ctrl+C.', ok ? 'info' : 'error')) }}><Copy size={14} /> Copy link</button>
              <button className="btn sm danger-outline" onClick={async () => { await del(`/api/admin/invites/${i.id}`); load() }}>Revoke</button>
            </div>
          ))}
        </div>
      )}
      <table className="admin-table">
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Joined</th><th /></tr></thead>
        <tbody>
          {rows.map((u) => (
            <tr key={u.id} className={u.is_active ? '' : 'inactive'}>
              <td><span className="row gap-sm"><Avatar user={u} size={28} showPresence />{u.name}</span></td>
              <td className="muted">{u.email}</td>
              <td><select value={u.role} disabled={u.id === user.id} onChange={(e) => upd(u, { role: e.target.value })}><option value="admin">Admin</option><option value="member">Member</option><option value="guest">Guest</option></select></td>
              <td>{u.is_active ? <span className="tag ok">Active</span> : <span className="tag">Deactivated</span>}</td>
              <td className="muted">{timeShort(u.created_at)}</td>
              <td>{u.id !== user.id && (
                <Menu trigger={<button className="icon-btn"><MoreHorizontal size={16} /></button>}>
                  <button onClick={() => window.confirm(`Reset ${u.name}'s password?`) && upd(u, { reset_password: true })}>Reset password</button>
                  {u.is_active ? <button className="danger" onClick={() => window.confirm(`Deactivate ${u.name}? They won't be able to sign in.`) && upd(u, { is_active: false })}>Deactivate</button>
                    : <button onClick={() => upd(u, { is_active: true })}>Reactivate</button>}
                </Menu>
              )}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {invite && <InviteModal onClose={() => setInvite(false)} onDone={() => { load() }} />}
      {addOpen && <AddPersonModal onClose={() => setAddOpen(false)} onDone={(r) => { setAddOpen(false); load(); setTemp({ name: r.user.name, email: r.user.email, pw: r.temp_password, isNew: true }) }} />}
      {temp && (
        <Modal title={temp.isNew ? 'Person added' : 'Temporary password'} onClose={() => setTemp(null)} footer={<button className="btn primary" onClick={() => setTemp(null)}>Done</button>}>
          <p>Share these sign-in details with <b>{temp.name}</b>. They can change the password in Settings after signing in.</p>
          <div className="signin-box">
            <div><small className="muted">Address</small><b>{window.location.origin}</b></div>
            <div><small className="muted">Email</small><b>{temp.email}</b></div>
          </div>
          <div className="code-box">{temp.pw} <button className="btn sm" onClick={() => { copyText(temp.pw).then((ok) => toast(ok ? 'Copied.' : 'Couldn\u2019t copy automatically \u2014 select the text and press Ctrl+C.', ok ? 'info' : 'error')) }}><Copy size={14} /></button></div>
        </Modal>
      )}
    </div>
  )
}

function AddPersonModal({ onClose, onDone }) {
  const { toast } = useApp()
  const [f, setF] = useState({ name: '', email: '', role: 'member', title: '' })
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try { onDone(await post('/api/admin/users', f)) } catch (e) { toast(e.message, 'error') } finally { setBusy(false) }
  }
  return (
    <Modal title="Add person" onClose={onClose} width={520}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy || !f.name.trim() || !f.email.trim()} onClick={save}>{busy ? 'Adding…' : 'Add person'}</button></>}>
      <div className="stack">
        <p className="muted small">Creates the account right away with a temporary password. Best for an intranet without email.</p>
        <Field label="Full name"><input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Email (used to sign in)"><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="divya@acknowledgerfirst.com" /></Field>
        <Field label="Job title (optional)"><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Role">
          <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
            <option value="member">Member — normal employee</option><option value="admin">Admin — can manage the organisation</option><option value="guest">Guest — client or vendor with limited access</option>
          </select>
        </Field>
      </div>
    </Modal>
  )
}

function InviteModal({ onClose, onDone }) {
  const { toast } = useApp()
  const [emails, setEmails] = useState('')
  const [role, setRole] = useState('member')
  const [result, setResult] = useState(null)
  const send = async () => {
    try { const r = await post('/api/admin/invites', { emails: emails.split(/[\s,;]+/).filter(Boolean), role }); setResult(r); onDone() } catch (e) { toast(e.message, 'error') }
  }
  return (
    <Modal title="Invite people" onClose={onClose} width={600}
      footer={result ? <button className="btn primary" onClick={onClose}>Done</button> : <><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!emails.trim()} onClick={send}>Create invites</button></>}>
      {!result ? (
        <div className="stack">
          <Field label="Email addresses" hint="One per line, or separated by commas. You can paste a whole list.">
            <textarea rows={5} autoFocus value={emails} onChange={(e) => setEmails(e.target.value)} placeholder={'divya@acknowledgerfirst.com\nharish@acknowledgerfirst.com'} />
          </Field>
          <Field label="Role">
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="member">Member — normal employee</option><option value="admin">Admin — can manage the organisation</option><option value="guest">Guest — client or vendor with limited access</option>
            </select>
          </Field>
        </div>
      ) : (
        <div className="stack">
          <p>Invites are ready. {result.invites.some((i) => i.emailed) ? 'Emails were sent.' : 'Copy each link and send it by email or WhatsApp. The person opens it, enters their name and chooses a password.'}</p>
          {result.invites.length === 0 && <p className="form-error">No new invites were created. Check the email addresses below.</p>}
          {result.invites.map((i) => (
            <div key={i.email} className="table-row"><span className="grow"><span>{i.email}{i.emailed && <small className="tag ok">Emailed</small>}</span><LinkField value={i.link} /></span>
              <button className="btn sm" onClick={() => { copyText(i.link).then((ok) => toast(ok ? 'Link copied.' : 'Couldn\u2019t copy automatically \u2014 select the text and press Ctrl+C.', ok ? 'info' : 'error')) }}><Copy size={14} /> Copy link</button></div>
          ))}
          {result.skipped.length > 0 && <p className="muted small">Already have accounts: {result.skipped.join(', ')}</p>}
        </div>
      )}
    </Modal>
  )
}

function TeamsAdmin() {
  const [list, setList] = useState(null)
  const load = () => get('/api/admin/teams').then(setList)
  useEffect(() => { load() }, [])
  if (!list) return <Spinner />
  return (
    <table className="admin-table">
      <thead><tr><th>Team</th><th>Privacy</th><th>Members</th><th>Channels</th><th>Owners</th><th /></tr></thead>
      <tbody>
        {list.map((t) => (
          <tr key={t.id} className={t.archived ? 'inactive' : ''}>
            <td><b>{t.name}</b></td><td>{t.visibility === 'private' ? 'Private' : 'Public'}</td><td>{t.members}</td><td>{t.channels}</td>
            <td className="muted">{t.owners.join(', ')}</td>
            <td><button className="btn sm" onClick={async () => { await patch(`/api/admin/teams/${t.id}`, { archived: !t.archived }); load() }}>{t.archived ? 'Restore' : 'Archive'}</button></td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function OrgSettings() {
  const { tenant, toast } = useApp()
  const [f, setF] = useState({ ...tenant })
  const [smtp, setSmtp] = useState({
    host: '', port: 587, username: '', password: '', from_address: '',
    security: 'starttls', password_configured: false, clear_password: false,
  })
  const [smtpReady, setSmtpReady] = useState(false)
  const [smtpBusy, setSmtpBusy] = useState(false)
  const [testEmail, setTestEmail] = useState('')
  useEffect(() => {
    get('/api/admin/smtp').then((r) => {
      setSmtp({ ...r, password: '', clear_password: false })
      setSmtpReady(true)
    }).catch((e) => toast(e.message, 'error'))
  }, [toast])
  const save = async () => { try { await patch('/api/admin/tenant', f); toast('Settings saved.') } catch (e) { toast(e.message, 'error') } }
  const saveSmtp = async () => {
    setSmtpBusy(true)
    try {
      const { password, clear_password, ...fields } = smtp
      const saved = await patch('/api/admin/smtp', { ...fields, password, clear_password })
      setSmtp({ ...saved, password: '', clear_password: false })
      toast('SMTP settings saved.')
    } catch (e) { toast(e.message, 'error') } finally { setSmtpBusy(false) }
  }
  const sendTest = async () => {
    setSmtpBusy(true)
    try {
      await post('/api/admin/smtp/test', { email: testEmail })
      toast('Test email sent.')
    } catch (e) { toast(e.message, 'error') } finally { setSmtpBusy(false) }
  }
  return (
    <div className="stack narrow-form">
      <Field label="Organisation name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <Field label="Brand colour" hint="Used for buttons and highlights for everyone in your organisation">
        <div className="row gap-sm"><input type="color" value={f.brand_color} onChange={(e) => setF({ ...f, brand_color: e.target.value })} /><span className="muted">{f.brand_color}</span></div>
      </Field>
      <h4>Policies</h4>
      <Toggle label="Members can create teams" checked={f.members_can_create_teams} onChange={(v) => setF({ ...f, members_can_create_teams: v })} />
      <Toggle label="Guests can join meetings from a link" checked={f.allow_guests} onChange={(v) => setF({ ...f, allow_guests: v })} />
      <Toggle label="People can delete their own messages" checked={f.allow_message_delete} onChange={(v) => setF({ ...f, allow_message_delete: v })} />
      <button className="btn primary" onClick={save}>Save settings</button>
      <div className="card stack">
        <h4><Mail size={16} /> Email (SMTP)</h4>
        {smtpReady && smtp.using_environment && <p className="muted small">Server environment SMTP is active until you save an organization-specific configuration.</p>}
        <Field label="SMTP host"><input value={smtp.host} onChange={(e) => setSmtp({ ...smtp, host: e.target.value })} placeholder="smtp.example.com" /></Field>
        <div className="row gap">
          <Field label="Port"><input type="number" min="1" max="65535" value={smtp.port} onChange={(e) => setSmtp({ ...smtp, port: e.target.value })} /></Field>
          <Field label="Security">
            <select value={smtp.security} onChange={(e) => setSmtp({ ...smtp, security: e.target.value })}>
              <option value="starttls">STARTTLS</option>
              <option value="ssl">SSL/TLS</option>
              <option value="none">None</option>
            </select>
          </Field>
        </div>
        <Field label="Username (optional)"><input autoComplete="username" value={smtp.username} onChange={(e) => setSmtp({ ...smtp, username: e.target.value })} /></Field>
        <Field label="Password" hint={smtp.using_environment ? 'Server credentials are not returned to this dashboard. Enter the password to save it with this organization-specific configuration.' : smtp.password_configured ? 'A password is saved. Leave blank to keep it unchanged.' : 'Leave blank if your SMTP server does not require authentication.'}>
          <input type="password" autoComplete="new-password" value={smtp.password} onChange={(e) => setSmtp({ ...smtp, password: e.target.value, clear_password: false })} />
        </Field>
        {smtp.password_configured && <Toggle label="Remove saved password" checked={smtp.clear_password} onChange={(v) => setSmtp({ ...smtp, clear_password: v, password: '' })} />}
        <Field label="From address"><input value={smtp.from_address} onChange={(e) => setSmtp({ ...smtp, from_address: e.target.value })} placeholder="Ackord <no-reply@example.com>" /></Field>
        <button className="btn primary" disabled={!smtpReady || smtpBusy} onClick={saveSmtp}>{smtpBusy ? 'Saving…' : 'Save SMTP settings'}</button>
        <div className="row gap">
          <Field label="Send a test email to"><input type="email" value={testEmail} onChange={(e) => setTestEmail(e.target.value)} placeholder="you@example.com" /></Field>
          <button className="btn" disabled={!smtpReady || smtpBusy || !testEmail.trim()} onClick={sendTest}><Send size={14} /> Send test</button>
        </div>
      </div>
    </div>
  )
}

function AuditLog() {
  const [list, setList] = useState(null)
  useEffect(() => { get('/api/admin/audit').then(setList) }, [])
  if (!list) return <Spinner />
  const label = { 'user.invite': 'Invited', 'user.update': 'Updated user', 'team.create': 'Created team', 'team.update': 'Updated team', 'team.archive': 'Archived team', 'team.restore': 'Restored team', 'tenant.update': 'Changed settings' }
  return (
    <table className="admin-table">
      <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Details</th><th>IP</th></tr></thead>
      <tbody>{list.map((r) => <tr key={r.id}><td className="muted">{timeFull(r.created_at)}</td><td>{r.actor}</td><td>{label[r.action] || r.action}</td><td>{r.target}</td><td className="muted">{r.ip}</td></tr>)}</tbody>
    </table>
  )
}

export default function Admin() {
  const [tab, setTab] = useState('overview')
  return (
    <div className="page">
      <div className="page-head"><h2>Admin</h2><span className="muted">Manage people, teams and settings for your organisation</span></div>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'overview', label: 'Overview' }, { value: 'people', label: 'People' }, { value: 'teams', label: 'Teams' }, { value: 'settings', label: 'Settings' }, { value: 'audit', label: 'Audit log' }]} />
      <div className="scroll pad">
        {tab === 'overview' && <Overview />}
        {tab === 'people' && <People />}
        {tab === 'teams' && <TeamsAdmin />}
        {tab === 'settings' && <OrgSettings />}
        {tab === 'audit' && <AuditLog />}
      </div>
    </div>
  )
}
