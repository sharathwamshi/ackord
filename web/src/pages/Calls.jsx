import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Phone, Video, MessageSquare, Search, Link2 } from 'lucide-react'
import { post } from '../api'
import { useApp } from '../store'
import { PRESENCE } from '../util'
import { Avatar } from '../components/ui'
import { startCall } from './Chat'

const FILTERS = [
  { id: 'all', label: 'All', matches: () => true },
  { id: 'available', label: 'Available', matches: (p) => p.presence === 'available' },
  { id: 'away', label: 'Away', matches: (p) => p.presence === 'away' || p.presence === 'brb' },
  { id: 'offline', label: 'Offline', matches: (p) => p.presence === 'offline' },
]

export default function Calls() {
  const { people, user, toast } = useApp()
  const nav = useNavigate()
  const location = useLocation()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('all')
  const teammates = Object.values(people).filter((p) => p.id !== user.id)
  const counts = Object.fromEntries(FILTERS.map(({ id, matches }) => [id, teammates.filter(matches).length]))
  const list = teammates
    .filter((p) => !q || [p.name, p.title, p.email].some((value) => (value || '').toLowerCase().includes(q.toLowerCase())))
    .filter((p) => FILTERS.find((item) => item.id === filter).matches(p))
    .sort((a, b) => (a.presence === 'offline') - (b.presence === 'offline') || a.name.localeCompare(b.name))
  const chat = async (id) => {
    try { const c = await post('/api/conversations', { user_ids: [id] }); nav(`/app/chat/${c.id}`) } catch (e) { toast(e.message, 'error') }
  }
  const meetNow = async () => {
    try { const m = await post('/api/meetings/instant', { title: `${user.name}'s meeting` }); nav(`/app/meet/${m.id}?video=1`) } catch (e) { toast(e.message, 'error') }
  }
  return (
    <div className="page">
      <div className="page-head">
        <h2>Calls</h2>
        <button className="btn primary" onClick={meetNow}><Link2 size={16} /> Start a meeting and share the link</button>
      </div>
      <div className="scroll pad">
        <div className="calls-toolbar">
          <div className="call-filters" role="tablist" aria-label="Filter teammates by availability">
            {FILTERS.map(({ id, label }) => (
              <button key={id} type="button" role="tab" aria-selected={filter === id}
                className={filter === id ? 'active' : ''} onClick={() => setFilter(id)}>
                {label}<span>{counts[id]}</span>
              </button>
            ))}
          </div>
          <label className="panel-search wide calls-search"><Search size={15} /><input placeholder="Find someone to call" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        </div>
        {list.length > 0 ? (
          <div className="call-list">
            {list.map((p) => {
              const presence = PRESENCE[p.presence] || PRESENCE.offline
              return (
                <div key={p.id} className="call-row">
                  <Avatar user={p} size={40} showPresence />
                  <div className="grow call-person">
                    <b>{p.name}</b>
                    <small className="muted">{p.title || p.email} · {presence.label}</small>
                  </div>
                  <div className="call-actions">
                    <button className="icon-btn" type="button" title={`Chat with ${p.name}`} aria-label={`Chat with ${p.name}`} onClick={() => chat(p.id)}><MessageSquare size={18} /></button>
                    <button className="icon-btn" type="button" title={`Audio call ${p.name}`} aria-label={`Audio call ${p.name}`} onClick={() => startCall(nav, toast, { user_ids: [p.id], video: false, returnTo: location.pathname + location.search })}><Phone size={18} /></button>
                    <button className="icon-btn" type="button" title={`Video call ${p.name}`} aria-label={`Video call ${p.name}`} onClick={() => startCall(nav, toast, { user_ids: [p.id], video: true, returnTo: location.pathname + location.search })}><Video size={18} /></button>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <p className="muted call-empty">{teammates.length ? 'No teammates match your search and availability filter.' : 'No one else here yet. Ask your admin to invite people.'}</p>
        )}
      </div>
    </div>
  )
}
