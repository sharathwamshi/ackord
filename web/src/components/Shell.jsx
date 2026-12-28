import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Bell, MessageSquare, Users, CalendarDays, Phone, Files, Sparkles, Shield, Search, LogOut, Settings, HelpCircle,
  Bookmark, PhoneOff, Video, WifiOff, Check, X, Menu as MenuIcon,
  RefreshCw,
} from 'lucide-react'
import { patch, post } from '../api'
import { useApp } from '../store'
import { PRESENCE } from '../util'
import { Avatar, Menu, Modal } from './ui'
import { Logo } from '../pages/Auth'
import { ActiveCall } from '../pages/Meeting'
import SettingsModal from '../pages/Settings'
import SavedModal from '../pages/Saved'
import packageJson from '../../package.json'

const NAV = [
  { to: '/app/activity', label: 'Activity', icon: Bell, badge: 'activity' },
  { to: '/app/chat', label: 'Chat', icon: MessageSquare, badge: 'chat' },
  { to: '/app/teams', label: 'Teams', icon: Users, badge: 'teams' },
  { to: '/app/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/app/calls', label: 'Calls', icon: Phone },
  { to: '/app/files', label: 'Files', icon: Files },
  { to: '/app/assistant', label: 'Assistant', icon: Sparkles },
]

function StatusMenu({ onOpenSettings }) {
  const { user, updateUser, logout, toast } = useApp()
  const [saved, setSaved] = useState(false)
  const setStatus = async (status) => {
    try { updateUser(await patch('/api/auth/me', { status })) } catch (e) { toast(e.message, 'error') }
  }
  return (
    <>
      <Menu trigger={<button className="me-btn" aria-label="Your profile and status"><Avatar user={{ ...user, presence: user.status }} size={32} showPresence /></button>}>
        <div className="menu-head"><Avatar user={{ ...user, presence: user.status }} size={40} /><div><b>{user.name}</b><small>{user.email}</small></div></div>
        {['available', 'busy', 'dnd', 'brb', 'away'].map((s) => (
          <button key={s} onClick={() => setStatus(s)}>
            <i className="dot" style={{ background: PRESENCE[s].color }} /> {PRESENCE[s].label} {user.status === s && <Check size={14} className="ml-auto" />}
          </button>
        ))}
        <hr />
        <button onClick={onOpenSettings}><Settings size={15} /> Settings and profile</button>
        <button onClick={() => setSaved(true)}><Bookmark size={15} /> Saved messages</button>
        <button onClick={logout}><LogOut size={15} /> Sign out</button>
      </Menu>
      {saved && <SavedModal onClose={() => setSaved(false)} />}
    </>
  )
}

function IncomingCall() {
  const { incomingCall, setIncomingCall } = useApp()
  const nav = useNavigate()
  const location = useLocation()
  const audio = useRef(null)
  useEffect(() => {
    if (!incomingCall) return
    const t = setTimeout(() => setIncomingCall(null), 35000)
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)()
      const ring = () => { const o = ctx.createOscillator(); const g = ctx.createGain(); o.frequency.value = 660; g.gain.value = 0.06; o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.35) }
      ring(); audio.current = setInterval(ring, 1600)
      return () => { clearTimeout(t); clearInterval(audio.current); ctx.close() }
    } catch { return () => clearTimeout(t) }
  }, [incomingCall, setIncomingCall])
  if (!incomingCall) return null
  const c = incomingCall
  const decline = () => { post(`/api/calls/${c.meeting_id}/decline`).catch(() => {}); setIncomingCall(null) }
  const accept = () => {
    setIncomingCall(null)
    nav(`/app/meet/${c.meeting_id}?video=${c.video ? 1 : 0}`, { state: { returnTo: location.pathname + location.search } })
  }
  return (
    <div className="call-pop">
      <Avatar user={c.caller} size={56} />
      <div className="grow"><b>{c.caller.name}</b><small>Incoming {c.video ? 'video' : 'audio'} call…</small></div>
      <button className="round-btn danger" onClick={decline} title="Decline"><PhoneOff size={20} /></button>
      <button className="round-btn success" onClick={accept} title="Accept">{c.video ? <Video size={20} /> : <Phone size={20} />}</button>
    </div>
  )
}

function LobbyRequests() {
  const { lobby, setLobby, toast } = useApp()
  if (!lobby.length) return null
  const decide = async (r, admit) => {
    try { await post(`/api/meetings/${r.meeting_id}/lobby/${r.request_id}`, { admit }) } catch (e) { toast(e.message, 'error') }
    setLobby((l) => l.filter((x) => x.request_id !== r.request_id))
  }
  return (
    <div className="lobby-stack">
      {lobby.map((r) => (
        <div key={r.request_id} className="lobby-pop">
          <div className="grow"><b>{r.name}</b><small>is waiting in the lobby of {r.meeting_title}</small></div>
          <button className="btn sm" onClick={() => decide(r, false)}><X size={14} /> Deny</button>
          <button className="btn primary sm" onClick={() => decide(r, true)}><Check size={14} /> Admit</button>
        </div>
      ))}
    </div>
  )
}

export default function Shell() {
  const { user, tenant, badges, connected, refreshAll, toast } = useApp()
  const nav = useNavigate()
  const location = useLocation()
  const [q, setQ] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const refreshLock = useRef(false)
  const lastRefreshToast = useRef(0)
  const refresh = async () => {
    if (refreshLock.current) return
    refreshLock.current = true
    setRefreshing(true)
    try {
      await refreshAll()
      if (Date.now() - lastRefreshToast.current > 4200) {
        toast('Refreshed', 'info')
        lastRefreshToast.current = Date.now()
      }
    } catch {
      toast('Could not refresh. Please try again.', 'error')
    } finally {
      refreshLock.current = false
      setRefreshing(false)
    }
  }
  const clearSearch = () => {
    setQ('')
    if (location.pathname === '/app/search') nav('/app/search')
  }
  useEffect(() => {
    setQ('')
  }, [location.pathname])
  useEffect(() => {
    const k = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') { e.preventDefault(); document.getElementById('global-search')?.focus() }
      if (e.key === 'Escape' && document.activeElement?.id === 'global-search') clearSearch()
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])
  const items = user.role === 'admin'
    ? [...NAV.slice(0, -2), { to: '/app/admin', label: 'Admin', icon: Shield }, ...NAV.slice(-2)]
    : NAV
  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-left"><Logo size={28} /><span className="org-name">{tenant.name}</span></div>
        <form className="global-search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) nav(`/app/search?q=${encodeURIComponent(q.trim())}`) }}>
          <Search size={16} />
          <input id="global-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search messages, people, files (Ctrl+E)" />
          {q && <button className="search-clear" type="button" onClick={clearSearch} aria-label="Clear search"><X size={14} /></button>}
        </form>
        <div className="topbar-right">
          {!connected && <span className="offline-pill"><WifiOff size={14} /> Reconnecting…</span>}
          <button className="btn sm topbar-refresh" type="button" title="Refresh" aria-label="Refresh" onClick={refresh} disabled={refreshing}>
            <RefreshCw size={15} className={refreshing ? 'spinning' : ''} />
            <span>Refresh</span>
          </button>
          <StatusMenu onOpenSettings={() => setSettingsOpen(true)} />
          <span className="app-version" title={`Version ${packageJson.version}`}>v{packageJson.version}</span>
        </div>
      </header>
      <nav className="rail">
        {items.map(({ to, label, icon: Icon, badge }) => (
          <NavLink key={to} to={to} className={({ isActive }) => `rail-item ${isActive ? 'active' : ''}`}>
            <span className="rail-icon"><Icon size={21} />{badge && badges[badge] > 0 && <i className="badge">{badges[badge] > 99 ? '99+' : badges[badge]}</i>}</span>
            <span>{label}</span>
          </NavLink>
        ))}
        <div className="rail-footer">
          <button type="button" className={`rail-item ${settingsOpen ? 'active' : ''}`} onClick={() => setSettingsOpen(true)}>
            <span className="rail-icon"><Settings size={21} /></span><span>Settings</span>
          </button>
          <button type="button" className="rail-item" onClick={() => setHelpOpen(true)}>
            <span className="rail-icon"><HelpCircle size={21} /></span><span>Help</span>
          </button>
        </div>
      </nav>
      <main className="content"><Outlet /></main>
      <nav className="bottom-nav">
        {items.slice(0, 4).map(({ to, label, icon: Icon, badge }) => (
          <NavLink key={to} to={to} className={({ isActive }) => `bn-item ${isActive ? 'active' : ''}`}>
            <span className="rail-icon"><Icon size={20} />{badge && badges[badge] > 0 && <i className="badge">{badges[badge]}</i>}</span>
            <span>{label}</span>
          </NavLink>
        ))}
        <Menu align="right up" trigger={<button className="bn-item"><span className="rail-icon"><MenuIcon size={20} /></span><span>More</span></button>}>
          {items.slice(4).map(({ to, label, icon: Icon }) => <button key={to} onClick={() => nav(to)}><Icon size={16} /> {label}</button>)}
          <hr />
          <button onClick={() => setSettingsOpen(true)}><Settings size={16} /> Settings</button>
          <button onClick={() => setHelpOpen(true)}><HelpCircle size={16} /> Help</button>
        </Menu>
      </nav>
      <IncomingCall />
      <LobbyRequests />
      <ActiveCall />
      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}
      {helpOpen && (
        <Modal title="Help" onClose={() => setHelpOpen(false)}>
          <div className="stack">
            <p>For sign-in, invitations, or workspace access, contact your Ackord administrator.</p>
            <p className="muted">For help using chat, teams, meetings, or files, open the matching section from the sidebar.</p>
          </div>
        </Modal>
      )}
    </div>
  )
}
