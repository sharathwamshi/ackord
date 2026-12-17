import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Edit, Phone, Video, Search, Users, UserPlus, BellOff, Bell, Pin, Eye, EyeOff, LogOut, MessageSquare, Sparkles, MoreHorizontal, Trash2 } from 'lucide-react'
import { del, get, patch, post } from '../api'
import { useApp } from '../store'
import { dayLabel, timeShort, PRESENCE } from '../util'
import { Avatar, Empty, Menu, Modal, PeoplePicker, Spinner, Tabs, Field } from '../components/ui'
import { Composer, MessageItem, TypingLine, useTyping } from '../components/messages'
import { FileTable } from './Files'
import AiPanel from './AiPanel'

export function NewChatModal({ onClose, onCreated, initial = [] }) {
  const { toast } = useApp()
  const [sel, setSel] = useState(initial)
  const [title, setTitle] = useState('')
  const { user } = useApp()
  const create = async () => {
    try { const c = await post('/api/conversations', { user_ids: sel, title: sel.length > 1 ? title : undefined }); onCreated(c) } catch (e) { toast(e.message, 'error') }
  }
  return (
    <Modal title="New chat" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!sel.length} onClick={create}>Start chat</button></>}>
      <PeoplePicker selected={sel} onChange={setSel} exclude={[user.id]} placeholder="Who do you want to chat with?" />
      {sel.length > 1 && <Field label="Group name (optional)"><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Launch team" /></Field>}
    </Modal>
  )
}

export function startCall(nav, toast, { conversation_id, user_ids, video }) {
  return post('/api/calls', { conversation_id, user_ids, video })
    .then((m) => nav(`/app/meet/${m.id}?video=${video ? 1 : 0}`))
    .catch((e) => toast(e.message, 'error'))
}

function ConvRow({ c, active, onClick, hidden, onRestore }) {
  const { user } = useApp()
  const other = c.members.find((m) => m.id !== user.id) || c.members[0]
  return (
    <div className="list-row-wrap">
      <button className={`list-row ${active ? 'active' : ''} ${c.unread ? 'unread' : ''}`} onClick={onClick}>
        {c.kind === 'dm' ? <Avatar user={other} size={36} showPresence />
          : <span className="avatar group" style={{ width: 36, height: 36 }}><Users size={16} /></span>}
        <span className="grow ellipsis">
          <span className="row between"><b className="ellipsis">{c.title}</b><small className="muted">{timeShort(c.last_message_at)}</small></span>
          <span className="row between"><small className="ellipsis muted">{c.last_message ? `${c.last_message.sender === user.name ? 'You' : c.last_message.sender.split(' ')[0]}: ${c.last_message.body}` : 'No messages yet'}</small>
            {c.unread > 0 && <i className="count">{c.unread}</i>}{c.muted && <BellOff size={12} className="muted" />}</span>
        </span>
      </button>
      {hidden && <button className="icon-btn restore-chat" title="Unhide chat" aria-label={`Unhide ${c.title}`} onClick={onRestore}><Eye size={16} /></button>}
    </div>
  )
}

export default function Chat() {
  const { id } = useParams()
  const nav = useNavigate()
  const { on, toast } = useApp()
  const [list, setList] = useState(null)
  const [filter, setFilter] = useState('')
  const [newOpen, setNewOpen] = useState(false)
  const [showHidden, setShowHidden] = useState(false)

  const load = useCallback(() => get(`/api/conversations${showHidden ? '?hidden=1' : ''}`).then(setList).catch(() => setList([])), [showHidden])
  const unhide = async (c) => {
    try {
      await patch(`/api/conversations/${c.id}`, { hidden: false })
      load()
    } catch (e) { toast(e.message, 'error') }
  }
  useEffect(() => { load() }, [load])
  useEffect(() => {
    const offs = [on('message:new', (m) => m.conversation_id && load()), on('conversations:changed', load), on('read', load)]
    return () => offs.forEach((f) => f())
  }, [on, load])

  const shown = (list || []).filter((c) => !filter || c.title.toLowerCase().includes(filter.toLowerCase()))
    .sort((a, b) => (b.pinned - a.pinned))
  return (
    <div className={`split ${id ? 'has-detail' : ''}`}>
      <aside className="panel">
        <div className="panel-head">
          <h2>{showHidden ? 'Hidden chats' : 'Chat'}</h2>
          <div className="row gap-sm">
            <button className="btn ghost sm" title={showHidden ? 'Show chats' : 'Show hidden chats'} onClick={() => setShowHidden((v) => !v)}>
              <EyeOff size={15} /> {showHidden ? 'Chats' : 'Hidden'}
            </button>
            {!showHidden && <button className="icon-btn" title="New chat" onClick={() => setNewOpen(true)}><Edit size={18} /></button>}
          </div>
        </div>
        <div className="panel-search"><Search size={15} /><input placeholder="Filter by name" value={filter} onChange={(e) => setFilter(e.target.value)} /></div>
        <div className="panel-list">
          {list === null ? <Spinner /> : shown.length === 0
            ? <Empty icon={MessageSquare} title={showHidden ? 'No hidden chats' : 'No chats yet'}
              text={showHidden ? 'Chats you hide will appear here.' : 'Start a one-to-one or group chat.'}
              action={!showHidden && <button className="btn primary" onClick={() => setNewOpen(true)}>New chat</button>} />
            : shown.map((c) => <ConvRow key={c.id} c={c} active={String(c.id) === id}
              onClick={() => nav(`/app/chat/${c.id}`)} hidden={showHidden} onRestore={() => unhide(c)} />)}
        </div>
      </aside>
      <section className="detail">
        {id ? <Conversation key={id} id={Number(id)} onChanged={load} />
          : <Empty icon={MessageSquare} title="Pick a chat" text="Choose a chat on the left, or start a new one." action={<button className="btn primary" onClick={() => setNewOpen(true)}>New chat</button>} />}
      </section>
      {newOpen && <NewChatModal onClose={() => setNewOpen(false)} onCreated={(c) => { setNewOpen(false); load(); nav(`/app/chat/${c.id}`) }} />}
    </div>
  )
}

export function useMessageStream(kind, id) {
  const { on, markRead } = useApp()
  const [msgs, setMsgs] = useState(null)
  const [hasMore, setHasMore] = useState(false)
  const base = kind === 'channel' ? `/api/channels/${id}/messages` : `/api/conversations/${id}/messages`
  const key = kind === 'channel' ? 'channel_id' : 'conversation_id'

  useEffect(() => {
    setMsgs(null)
    get(base).then((d) => { setMsgs(d.messages); setHasMore(d.has_more) }).catch(() => setMsgs([]))
    markRead({ [key]: id })
  }, [base, id, key, markRead])

  useEffect(() => {
    const upsert = (m) => {
      if (m[key] !== id) return
      setMsgs((list) => {
        if (!list) return list
        if (m.parent_id) {
          return list.map((p) => p.id === m.parent_id
            ? { ...p, replies: [...(p.replies || []).filter((r) => r.id !== m.id), m], reply_count: (p.reply_count || 0) + ((p.replies || []).some((r) => r.id === m.id) ? 0 : 1) }
            : p)
        }
        return list.some((x) => x.id === m.id)
          ? list.map((x) => x.id === m.id ? { ...x, ...m, saved: m.saved ?? x.saved } : x)
          : [...list, m]
      })
      if (document.hasFocus()) markRead({ [key]: id })
    }
    const reloadOnRead = (data) => {
      if (data?.conversation_id === Number(id)) get(base).then((d) => setMsgs(d.messages)).catch(() => {})
    }
    const offs = [on('message:new', upsert), on('message:update', upsert), on('read', reloadOnRead)]
    return () => offs.forEach((f) => f())
  }, [on, id, key, markRead])

  const loadMore = async () => {
    if (!msgs || !msgs.length) return
    const d = await get(`${base}?before=${msgs[0].id}`)
    setMsgs((l) => [...d.messages, ...l]); setHasMore(d.has_more)
  }
  return { msgs, setMsgs, hasMore, loadMore }
}

function DayDivider({ label }) { return <div className="day-divider"><span>{label}</span></div> }

function Conversation({ id, onChanged }) {
  const { user, on, toast, people } = useApp()
  const nav = useNavigate()
  const [conv, setConv] = useState(null)
  const [tab, setTab] = useState('chat')
  const [addOpen, setAddOpen] = useState(false)
  const [rename, setRename] = useState(false)
  const [ai, setAi] = useState(false)
  const { msgs, hasMore, loadMore } = useMessageStream('conv', id)
  const scroller = useRef(null)
  const stick = useRef(true)
  const typing = useTyping(useCallback((t) => t.conversation_id === id, [id]))

  const load = useCallback(() => get(`/api/conversations/${id}`).then(setConv).catch(() => nav('/app/chat')), [id, nav])
  useEffect(() => { load() }, [load])
  useEffect(() => on('conversations:changed', load), [on, load])

  useLayoutEffect(() => {
    const el = scroller.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [msgs])

  if (!conv) return <Spinner />
  const other = conv.members.find((m) => m.id !== user.id)
  const memberIds = conv.members.map((m) => m.id)
  const live = other && people[other.id]
  const update = async (body) => { try { setConv(await patch(`/api/conversations/${id}`, body)); onChanged() } catch (e) { toast(e.message, 'error') } }
  const deleteChat = async () => {
    if (!window.confirm('Delete this chat from your chat list? It will only be hidden for you.')) return
    try {
      await patch(`/api/conversations/${id}`, { hidden: true })
      onChanged()
      nav('/app/chat')
    } catch (e) { toast(e.message, 'error') }
  }

  let lastDay = ''
  return (
    <div className="conv">
      <div className="detail-head">
        <div className="row gap">
          <button className="icon-btn mobile-back" onClick={() => nav('/app/chat')} aria-label="Back"><ArrowLeft size={18} /></button>
          {conv.kind === 'dm' ? <Avatar user={other} size={36} showPresence /> : <span className="avatar group" style={{ width: 36, height: 36 }}><Users size={16} /></span>}
          <div>
            <h3>{conv.title}</h3>
            {conv.kind === 'dm'
              ? <small className="muted">{live ? (live.status_message || PRESENCE[live.presence]?.label) : ''}</small>
              : <button className="member-count" onClick={() => setAddOpen(true)}>{conv.members.length} people</button>}
          </div>
          <Tabs value={tab} onChange={setTab} tabs={[{ value: 'chat', label: 'Chat' }, { value: 'files', label: 'Files' }]} />
        </div>
        <div className="row gap-sm">
          <button className="btn ghost" title="Video call" onClick={() => startCall(nav, toast, { conversation_id: id, video: true })}><Video size={18} /></button>
          <button className="btn ghost" title="Audio call" onClick={() => startCall(nav, toast, { conversation_id: id, video: false })}><Phone size={18} /></button>
          <button className="btn ghost" title="Summarise with Assistant" onClick={() => setAi(true)}><Sparkles size={18} /></button>
          <button className="btn ghost danger" title="Delete chat" aria-label="Delete chat" onClick={deleteChat}><Trash2 size={18} /></button>
          {conv.kind !== 'dm' && (user.role === 'admin' || conv.created_by === user.id) && <button className="btn ghost" title="Manage people" aria-label="Manage people" onClick={() => setAddOpen(true)}><UserPlus size={18} /></button>}
          <Menu trigger={<button className="btn ghost" title="More"><MoreHorizontal size={18} /></button>}>
            <button onClick={() => update({ pinned: !conv.pinned })}><Pin size={15} /> {conv.pinned ? 'Unpin' : 'Pin'} chat</button>
            <button onClick={() => update({ muted: !conv.muted })}>{conv.muted ? <Bell size={15} /> : <BellOff size={15} />} {conv.muted ? 'Unmute' : 'Mute'}</button>
            {conv.kind === 'group' && <button onClick={() => setRename(true)}><Edit size={15} /> Rename group</button>}
            <button onClick={() => { update({ hidden: true }); nav('/app/chat') }}><EyeOff size={15} /> Hide chat</button>
            {conv.kind !== 'dm' && <button className="danger" onClick={async () => { await post(`/api/conversations/${id}/leave`); onChanged(); nav('/app/chat') }}><LogOut size={15} /> Leave</button>}
          </Menu>
        </div>
      </div>
      {tab === 'files' ? <div className="scroll pad"><FileTable source={`/api/conversations/${id}/files`} /></div> : (
        <>
          <div className="messages" ref={scroller} onScroll={(e) => { const el = e.target; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80 }}>
            {msgs === null ? <Spinner /> : (
              <>
                {hasMore && <button className="btn ghost load-more" onClick={loadMore}>Load earlier messages</button>}
                {msgs.length === 0 && <Empty icon={MessageSquare} title="Say hello 👋" text="This is the beginning of your chat." />}
                {msgs.map((m) => {
                  const d = dayLabel(m.created_at)
                  const show = d !== lastDay
                  lastDay = d
                  return <div key={m.id}>{show && <DayDivider label={d} />}<MessageItem m={m} bubble /></div>
                })}
              </>
            )}
          </div>
          <TypingLine names={typing} />
          <Composer target={{ conversation_id: id }} members={memberIds} onSent={() => { stick.current = true }} autoFocus />
        </>
      )}
      {addOpen && <AddPeople conv={conv} onClose={() => setAddOpen(false)} onDone={(c) => { setConv(c); setAddOpen(false) }} />}
      {rename && <RenameGroup conv={conv} onClose={() => setRename(false)} onSave={(t) => { update({ title: t }); setRename(false) }} />}
      {ai && <AiPanel target={{ conversation_id: id }} title={conv.title} onClose={() => setAi(false)} />}
    </div>
  )
}

function AddPeople({ conv, onClose, onDone }) {
  const [sel, setSel] = useState([])
  const { user, toast } = useApp()
  const canManage = user.role === 'admin' || conv.created_by === user.id
  const add = async () => { try { onDone(await post(`/api/conversations/${conv.id}/members`, { user_ids: sel })) } catch (e) { toast(e.message, 'error') } }
  const remove = async (member) => {
    if (!window.confirm(`Remove ${member.name} from this chat?`)) return
    try { onDone(await del(`/api/conversations/${conv.id}/members/${member.id}`)) } catch (e) { toast(e.message, 'error') }
  }
  return (
    <Modal title="Group members" onClose={onClose} width={560} footer={<><button className="btn" onClick={onClose}>Close</button>{canManage && <button className="btn primary" disabled={!sel.length} onClick={add}>Add selected</button>}</>}>
      <div className="stack">
        <h4>{conv.members.length} people in this chat</h4>
        <div className="table-list">
          {conv.members.map((member) => (
            <div key={member.id} className="table-row">
              <Avatar user={member} size={32} showPresence />
              <div className="grow"><b>{member.name}</b>{member.id === user.id && <small className="muted"> (you)</small>}</div>
              {canManage && member.id !== user.id && <button className="btn ghost danger" onClick={() => remove(member)}>Remove</button>}
            </div>
          ))}
        </div>
        {canManage && <>
          <h4>Add people</h4>
          <PeoplePicker selected={sel} onChange={setSel} exclude={conv.members.map((m) => m.id)} />
        </>}
      </div>
    </Modal>
  )
}

function RenameGroup({ conv, onClose, onSave }) {
  const [t, setT] = useState(conv.custom_title || '')
  return (
    <Modal title="Rename group" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={() => onSave(t)}>Save</button></>}>
      <Field label="Group name"><input autoFocus value={t} onChange={(e) => setT(e.target.value)} /></Field>
    </Modal>
  )
}
