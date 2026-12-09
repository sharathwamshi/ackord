import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Phone, Video, MessageSquare, Search, Link2 } from 'lucide-react'
import { post } from '../api'
import { useApp } from '../store'
import { PRESENCE } from '../util'
import { Avatar } from '../components/ui'
import { startCall } from './Chat'

export default function Calls() {
  const { people, user, toast } = useApp()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const list = Object.values(people).filter((p) => p.id !== user.id)
    .filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase()) || (p.title || '').toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (a.presence === 'offline') - (b.presence === 'offline') || a.name.localeCompare(b.name))
  const chat = async (id) => { const c = await post('/api/conversations', { user_ids: [id] }); nav(`/app/chat/${c.id}`) }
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
        <div className="panel-search wide"><Search size={15} /><input placeholder="Find someone to call" value={q} onChange={(e) => setQ(e.target.value)} autoFocus /></div>
        <div className="call-list">
          {list.map((p) => (
            <div key={p.id} className="call-row">
              <Avatar user={p} size={40} showPresence />
              <div className="grow"><b>{p.name}</b><small className="muted">{p.title || p.email} · {PRESENCE[p.presence]?.label}</small></div>
              <button className="btn ghost" title="Chat" onClick={() => chat(p.id)}><MessageSquare size={18} /></button>
              <button className="btn ghost" title="Audio call" onClick={() => startCall(nav, toast, { user_ids: [p.id], video: false })}><Phone size={18} /></button>
              <button className="btn ghost" title="Video call" onClick={() => startCall(nav, toast, { user_ids: [p.id], video: true })}><Video size={18} /></button>
            </div>
          ))}
          {list.length === 0 && <p className="muted">No one else here yet. Ask your admin to invite people.</p>}
        </div>
      </div>
    </div>
  )
}
