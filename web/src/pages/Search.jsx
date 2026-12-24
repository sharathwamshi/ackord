import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Search as SearchIcon, Hash, Users } from 'lucide-react'
import { get, post } from '../api'
import { Avatar, Empty, Spinner, Tabs } from '../components/ui'
import { FileChip, MessageText } from '../components/messages'
import { timeShort } from '../util'

export default function Search() {
  const [params] = useSearchParams()
  const q = params.get('q') || ''
  const nav = useNavigate()
  const [res, setRes] = useState(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [tab, setTab] = useState('messages')
  useEffect(() => {
    setRes(null)
    setError('')
    get(`/api/search?q=${encodeURIComponent(q)}`).then(setRes).catch((e) => setError(e.message))
  }, [q, retry])
  const openMsg = (m) => m.channel_id ? nav(`/app/teams/c/${m.channel_id}?msg=${m.root_id}`) : nav(`/app/chat/${m.conversation_id}`)
  const chat = async (id) => { const c = await post('/api/conversations', { user_ids: [id] }); nav(`/app/chat/${c.id}`) }
  return (
    <div className="page narrow">
      <div className="page-head"><h2>Results for “{q}”</h2></div>
      {error ? <div className="form-error" role="alert">{error} <button className="btn sm" onClick={() => setRetry((count) => count + 1)}>Retry</button></div> : res === null ? <Spinner /> : (
        <>
          <Tabs value={tab} onChange={setTab} tabs={[
            { value: 'messages', label: `Messages (${res.messages.length})` }, { value: 'people', label: `People (${res.people.length})` },
            { value: 'teams', label: `Teams and channels (${res.teams.length})` }, { value: 'files', label: `Files (${res.files.length})` }]} />
          <div className="scroll">
            {tab === 'messages' && (res.messages.length ? res.messages.map((m) => (
              <button key={m.id} className="search-hit" onClick={() => openMsg(m)}>
                <Avatar user={m.sender} size={32} />
                <span className="grow"><span className="row between"><b>{m.sender.name}</b><small className="muted">{m.where} · {timeShort(m.created_at)}</small></span><MessageText text={m.body} /></span>
              </button>
            )) : <Empty icon={SearchIcon} title="No messages found" />)}
            {tab === 'people' && (res.people.length ? res.people.map((p) => (
              <button key={p.id} className="search-hit" onClick={() => chat(p.id)}><Avatar user={p} size={36} showPresence /><span className="grow"><b>{p.name}</b><small className="muted">{p.title || p.email}</small></span></button>
            )) : <Empty icon={Users} title="No people found" />)}
            {tab === 'teams' && (res.teams.length ? res.teams.map((t) => (
              <button key={t.type + t.id} className="search-hit" onClick={() => t.type === 'channel' ? nav(`/app/teams/c/${t.id}`) : nav('/app/teams')}>
                {t.type === 'channel' ? <Hash size={20} /> : <Users size={20} />}<span className="grow"><b>{t.name}</b><small className="muted">{t.type === 'channel' ? t.team : 'Team'}</small></span>
              </button>
            )) : <Empty icon={Hash} title="No teams or channels found" />)}
            {tab === 'files' && (res.files.length ? <div className="files pad">{res.files.map((f) => <FileChip key={f.id} f={f} />)}</div> : <Empty icon={SearchIcon} title="No files found" />)}
          </div>
        </>
      )}
    </div>
  )
}
