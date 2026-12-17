import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft, Plus, ChevronDown, ChevronRight, Lock, Hash, MoreHorizontal, Video, Sparkles, Users, Settings, LogOut,
  BellOff, Bell, UserPlus, Archive, MessageSquarePlus, Search, CalendarPlus, Trash2,
} from 'lucide-react'
import { get, patch, post, del } from '../api'
import { useApp } from '../store'
import { Avatar, Empty, Field, Menu, Modal, PeoplePicker, Spinner, Tabs, Toggle } from '../components/ui'
import { Composer, MessageItem, TypingLine, useTyping } from '../components/messages'
import { useMessageStream } from './Chat'
import { FileTable } from './Files'
import AiPanel from './AiPanel'
import { ScheduleModal } from './Calendar'

export default function Teams() {
  const { cid } = useParams()
  const nav = useNavigate()
  const { on, user, tenant, toast } = useApp()
  const [teams, setTeams] = useState(null)
  const [open, setOpen] = useState({})
  const [create, setCreate] = useState(false)
  const [discover, setDiscover] = useState(false)
  const [manage, setManage] = useState(null)
  const [newChannel, setNewChannel] = useState(null)

  const load = useCallback(() => get('/api/teams').then((t) => { setTeams(t); return t }).catch(() => setTeams([])), [])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    const offs = [on('teams:changed', load), on('message:new', (m) => m.channel_id && load()), on('read', load)]
    return () => offs.forEach((f) => f())
  }, [on, load])
  useEffect(() => {
    if (!cid && teams && teams.length && window.innerWidth > 900) {
      const first = teams[0].channels && teams[0].channels[0]
      if (first) nav(`/app/teams/c/${first.id}`, { replace: true })
    }
  }, [cid, teams, nav])

  const canCreate = user.role === 'admin' || (user.role !== 'guest' && tenant.members_can_create_teams)
  return (
    <div className={`split ${cid ? 'has-detail' : ''}`}>
      <aside className="panel">
        <div className="panel-head">
          <h2>Teams</h2>
          <Menu trigger={<button className="icon-btn" title="Join or create a team"><Plus size={18} /></button>}>
            {canCreate && <button onClick={() => setCreate(true)}><Plus size={15} /> Create a team</button>}
            <button onClick={() => setDiscover(true)}><Search size={15} /> Join a team</button>
          </Menu>
        </div>
        <div className="panel-list">
          {teams === null ? <Spinner /> : teams.length === 0
            ? <Empty icon={Users} title="No teams yet" text="Teams group people, channels and files around a department or project."
              action={<div className="row gap-sm">{canCreate && <button className="btn primary" onClick={() => setCreate(true)}>Create a team</button>}<button className="btn" onClick={() => setDiscover(true)}>Join a team</button></div>} />
            : teams.map((t) => {
              const isOpen = open[t.id] !== false
              return (
                <div key={t.id} className="team-block">
                  <div className="team-row">
                    <button className="team-toggle" onClick={() => setOpen((o) => ({ ...o, [t.id]: !isOpen }))}>
                      {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      <span className="team-badge" style={{ background: t.color }}>{t.name.slice(0, 2).toUpperCase()}</span>
                      <b className="ellipsis">{t.name}</b>
                    </button>
                    <Menu trigger={<button className="icon-btn sm"><MoreHorizontal size={16} /></button>}>
                      <button onClick={() => setNewChannel(t)}><Hash size={15} /> Add channel</button>
                      <button onClick={() => setManage(t.id)}><Users size={15} /> Manage team</button>
                      <button className="danger" onClick={async () => { if (window.confirm(`Leave ${t.name}?`)) { await post(`/api/teams/${t.id}/leave`).catch(() => {}); load() } }}><LogOut size={15} /> Leave team</button>
                      {(t.my_role === 'owner' || user.role === 'admin') && (
                        <button className="danger" onClick={async () => {
                          if (!window.confirm(`Delete ${t.name}? This permanently removes the team, channels, and their messages.`)) return
                          try {
                            await del(`/api/teams/${t.id}`)
                            if (cid && t.channels?.some((c) => String(c.id) === cid)) nav('/app/teams')
                            load()
                          } catch (e) { toast(e.message, 'error') }
                        }}><Trash2 size={15} /> Delete team</button>
                      )}
                    </Menu>
                  </div>
                  {isOpen && (t.channels || []).map((c) => (
                    <button key={c.id} className={`channel-row ${String(c.id) === cid ? 'active' : ''} ${c.unread && !c.muted ? 'unread' : ''}`} onClick={() => nav(`/app/teams/c/${c.id}`)}>
                      {c.is_private ? <Lock size={13} /> : <Hash size={13} />}
                      <span className="grow ellipsis">{c.name}</span>
                      {c.muted ? <BellOff size={12} className="muted" /> : c.unread > 0 && <i className="count">{c.unread}</i>}
                    </button>
                  ))}
                </div>
              )
            })}
        </div>
      </aside>
      <section className="detail">
        {cid ? <ChannelView key={cid} id={Number(cid)} onChanged={load} onManage={setManage} />
          : <Empty icon={Users} title="Pick a channel" text="Choose a channel on the left to see its conversations." />}
      </section>
      {create && <CreateTeam onClose={() => setCreate(false)} onDone={(t) => { setCreate(false); load(); t.channels && nav(`/app/teams/c/${t.channels[0].id}`) }} />}
      {discover && <DiscoverTeams onClose={() => setDiscover(false)} onJoined={(t) => { setDiscover(false); load(); t.channels && nav(`/app/teams/c/${t.channels[0].id}`) }} />}
      {manage && <ManageTeam id={manage} onClose={() => { setManage(null); load() }} />}
      {newChannel && <CreateChannel team={newChannel} onClose={() => setNewChannel(null)} onDone={(c) => { setNewChannel(null); load(); nav(`/app/teams/c/${c.id}`) }} />}
    </div>
  )
}

function Thread({ m, channelId, members, focus }) {
  const [expanded, setExpanded] = useState(false)
  const [replying, setReplying] = useState(false)
  const replies = m.replies || []
  const shown = expanded ? replies : replies.slice(-2)
  const typing = useTyping(useCallback((t) => t.channel_id === channelId && t.parent_id === m.id, [channelId, m.id]))
  if (m.kind === 'system') return <MessageItem m={m} />
  return (
    <div className={`thread ${focus ? 'focus' : ''}`} id={`thread-${m.id}`}>
      <MessageItem m={m} canThread onReply={() => setReplying(true)} />
      {replies.length > 0 && (
        <div className="replies">
          {replies.length > 2 && !expanded && <button className="link-btn" onClick={() => setExpanded(true)}>{replies.length - 2} earlier {replies.length - 2 === 1 ? 'reply' : 'replies'}</button>}
          {shown.map((r) => <MessageItem key={r.id} m={r} compact />)}
        </div>
      )}
      <TypingLine names={typing} />
      {replying ? (
        <div className="reply-box"><Composer target={{ channel_id: channelId }} parentId={m.id} members={members} placeholder="Reply" compact autoFocus onSent={() => setExpanded(true)} /></div>
      ) : <button className="reply-btn" onClick={() => setReplying(true)}>↩ Reply</button>}
    </div>
  )
}

function ChannelView({ id, onChanged, onManage }) {
  const { toast } = useApp()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const focusId = Number(params.get('msg')) || null
  const [ch, setCh] = useState(null)
  const [tab, setTab] = useState('posts')
  const [composerOpen, setComposerOpen] = useState(false)
  const [ai, setAi] = useState(false)
  const [schedule, setSchedule] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [teamMembers, setTeamMembers] = useState([])
  const { msgs, hasMore, loadMore } = useMessageStream('channel', id)
  const scroller = useRef(null)
  const stick = useRef(true)

  const load = useCallback(() => get(`/api/channels/${id}`).then((c) => {
    setCh(c)
    get(`/api/teams/${c.team_id}`).then((t) => setTeamMembers(t.members || [])).catch(() => {})
  }).catch(() => nav('/app/teams')), [id, nav])
  useEffect(() => { load() }, [load])

  useLayoutEffect(() => {
    const el = scroller.current
    if (!el || !msgs) return
    if (focusId) {
      const t = document.getElementById(`thread-${focusId}`)
      if (t) { t.scrollIntoView({ block: 'center' }); return }
    }
    if (stick.current) el.scrollTop = el.scrollHeight
  }, [msgs, focusId])

  if (!ch) return <Spinner />
  const members = ch.is_private ? (ch.members || []).map((m) => m.id) : teamMembers.map((m) => m.id)
  const meetNow = async () => {
    try { const m = await post('/api/meetings/instant', { channel_id: id }); nav(`/app/meet/${m.id}?video=1`) } catch (e) { toast(e.message, 'error') }
  }
  const mute = async () => { await patch(`/api/channels/${id}`, { muted: !ch.muted }); load(); onChanged() }

  return (
    <div className="conv">
      <div className="detail-head">
        <div className="row gap">
          <button className="icon-btn mobile-back" onClick={() => nav('/app/teams')} aria-label="Back"><ArrowLeft size={18} /></button>
          <span className="team-badge lg" style={{ background: ch.team.color }}>{ch.team.name.slice(0, 2).toUpperCase()}</span>
          <div>
            <small className="muted">{ch.team.name}</small>
            <h3>{ch.is_private && <Lock size={14} />} {ch.name}</h3>
          </div>
          <Tabs value={tab} onChange={setTab} tabs={[{ value: 'posts', label: 'Posts' }, { value: 'files', label: 'Files' }, { value: 'about', label: 'Members' }]} />
        </div>
        <div className="row gap-sm">
          <Menu trigger={<button className="btn primary"><Video size={16} /> Meet <ChevronDown size={14} /></button>}>
            <button onClick={meetNow}><Video size={15} /> Meet now</button>
            <button onClick={() => setSchedule(true)}><CalendarPlus size={15} /> Schedule a meeting</button>
          </Menu>
          <button className="btn ghost" title="Summarise with Assistant" onClick={() => setAi(true)}><Sparkles size={18} /></button>
          <Menu trigger={<button className="btn ghost"><MoreHorizontal size={18} /></button>}>
            <button onClick={mute}>{ch.muted ? <Bell size={15} /> : <BellOff size={15} />} {ch.muted ? 'Turn on notifications' : 'Mute channel'}</button>
            {ch.can_manage && !ch.is_general && <button onClick={() => setEditOpen(true)}><Settings size={15} /> Edit channel</button>}
            <button onClick={() => onManage(ch.team_id)}><Users size={15} /> Manage team</button>
            {ch.can_manage && !ch.is_general && <button className="danger" onClick={async () => { if (window.confirm('Archive this channel?')) { await patch(`/api/channels/${id}`, { archived: true }); onChanged(); nav('/app/teams') } }}><Archive size={15} /> Archive channel</button>}
          </Menu>
        </div>
      </div>
      {tab === 'files' && <div className="scroll pad"><FileTable source={`/api/channels/${id}/files`} /></div>}
      {tab === 'about' && <ChannelMembers ch={ch} teamMembers={teamMembers} onChanged={load} />}
      {tab === 'posts' && (
        <>
          <div className="messages channel" ref={scroller} onScroll={(e) => { const el = e.target; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80 }}>
            {msgs === null ? <Spinner /> : (
              <>
                {hasMore && <button className="btn ghost load-more" onClick={loadMore}>Load earlier conversations</button>}
                {msgs.length === 0 && <Empty icon={MessageSquarePlus} title={`Welcome to ${ch.name}`} text={ch.description || 'Start a conversation with your team.'} />}
                {msgs.map((m) => <Thread key={m.id} m={m} channelId={id} members={members} focus={m.id === focusId} />)}
              </>
            )}
          </div>
          {composerOpen ? (
            <Composer target={{ channel_id: id }} members={members} allowSubject autoFocus placeholder="Start a new conversation. Type @ to mention someone."
              onSent={() => { stick.current = true; setComposerOpen(false) }} />
          ) : (
            <div className="new-post-bar"><button className="btn primary" onClick={() => setComposerOpen(true)}><MessageSquarePlus size={16} /> New conversation</button></div>
          )}
        </>
      )}
      {ai && <AiPanel target={{ channel_id: id }} title={`${ch.team.name} › ${ch.name}`} onClose={() => setAi(false)} />}
      {schedule && <ScheduleModal channel={ch} onClose={() => setSchedule(false)} onDone={() => setSchedule(false)} />}
      {editOpen && <EditChannel ch={ch} onClose={() => setEditOpen(false)} onDone={() => { setEditOpen(false); load(); onChanged() }} />}
    </div>
  )
}

function ChannelMembers({ ch, teamMembers, onChanged }) {
  const [add, setAdd] = useState(false)
  const [sel, setSel] = useState([])
  const [selectedMember, setSelectedMember] = useState(null)
  const [profileLoading, setProfileLoading] = useState(false)
  const profileRequest = useRef(0)
  const { toast } = useApp()
  const list = ch.is_private ? ch.members || [] : teamMembers
  const openProfile = async (member) => {
    const requestId = ++profileRequest.current
    setSelectedMember(member)
    setProfileLoading(true)
    try {
      const profile = await get(`/api/teams/${ch.team_id}/members/${member.id}`)
      if (profileRequest.current === requestId) setSelectedMember(profile)
    } catch (e) {
      if (profileRequest.current === requestId) {
        setSelectedMember(null)
        toast(e.message, 'error')
      }
    } finally {
      if (profileRequest.current === requestId) setProfileLoading(false)
    }
  }
  const closeProfile = () => {
    profileRequest.current += 1
    setProfileLoading(false)
    setSelectedMember(null)
  }
  return (
    <div className="scroll pad">
      <div className="row between"><h4>{list.length} {ch.is_private ? 'channel members' : 'team members'}</h4>
        {ch.is_private && <button className="btn" onClick={() => setAdd(true)}><UserPlus size={15} /> Add people</button>}</div>
      {ch.description && <p className="muted">{ch.description}</p>}
      <div className="people-grid">
        {list.map((m) => (
          <button key={m.id} type="button" className="person-card" onClick={() => openProfile(m)} aria-label={`View ${m.name}'s profile`}>
            <Avatar user={m} size={40} showPresence />
            <div><b>{m.name}</b>{m.team_role === 'owner' && <small className="tag">Owner</small>}</div>
          </button>
        ))}
      </div>
      {add && (
        <Modal title="Add people to channel" onClose={() => setAdd(false)}
          footer={<><button className="btn" onClick={() => setAdd(false)}>Cancel</button><button className="btn primary" onClick={async () => { await post(`/api/channels/${ch.id}/members`, { user_ids: sel }); setAdd(false); onChanged() }}>Add</button></>}>
          <p className="muted small">Only people in the team can be added.</p>
          <PeoplePicker selected={sel} onChange={setSel} exclude={list.map((m) => m.id)} />
        </Modal>
      )}
      {selectedMember && (
        <Modal title="Member profile" onClose={closeProfile} width={440}>
          {profileLoading ? <Spinner label="Loading profile…" /> : (
            <div className="stack">
              <div className="member-profile">
                <Avatar user={selectedMember} size={60} showPresence />
                <div>
                  <h3>{selectedMember.name}</h3>
                  {selectedMember.title && <small className="muted">{selectedMember.title}</small>}
                  {selectedMember.team_role === 'owner' && <small className="tag">Team owner</small>}
                </div>
              </div>
              <div className="member-profile-details">
                {selectedMember.email && <div><small className="muted">Email</small><a href={`mailto:${selectedMember.email}`}>{selectedMember.email}</a></div>}
                {selectedMember.phone && <div><small className="muted">Phone</small><a href={`tel:${selectedMember.phone}`}>{selectedMember.phone}</a></div>}
                {!selectedMember.email && !selectedMember.phone && <small className="muted">No contact information has been provided.</small>}
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  )
}

function CreateTeam({ onClose, onDone }) {
  const { toast, user } = useApp()
  const [f, setF] = useState({ name: '', description: '', visibility: 'public' })
  const [sel, setSel] = useState([])
  const [step, setStep] = useState(1)
  const save = async () => {
    try { onDone(await post('/api/teams', { ...f, member_ids: sel })) } catch (e) { toast(e.message, 'error') }
  }
  return (
    <Modal title={step === 1 ? 'Create a team' : `Add people to ${f.name}`} onClose={onClose}
      footer={step === 1
        ? <><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!f.name.trim()} onClick={() => setStep(2)}>Next</button></>
        : <><button className="btn" onClick={() => setStep(1)}>Back</button><button className="btn primary" onClick={save}>{sel.length ? 'Create team' : 'Skip and create'}</button></>}>
      {step === 1 ? (
        <div className="stack">
          <Field label="Team name"><input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Sales, Project Phoenix" /></Field>
          <Field label="Description (optional)"><textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          <div className="choice-row">
            {[['public', 'Public', 'Anyone in your organisation can find and join'], ['private', 'Private', 'Only people you add can join']].map(([v, l, d]) => (
              <button key={v} type="button" className={`choice ${f.visibility === v ? 'on' : ''}`} onClick={() => setF({ ...f, visibility: v })}><b>{l}</b><small>{d}</small></button>
            ))}
          </div>
        </div>
      ) : <PeoplePicker selected={sel} onChange={setSel} exclude={[user.id]} />}
    </Modal>
  )
}

function DiscoverTeams({ onClose, onJoined }) {
  const [list, setList] = useState(null)
  const { toast } = useApp()
  useEffect(() => { get('/api/teams/discover').then(setList) }, [])
  const join = async (t) => { try { onJoined(await post(`/api/teams/${t.id}/join`)) } catch (e) { toast(e.message, 'error') } }
  return (
    <Modal title="Join a team" onClose={onClose} width={620}>
      {list === null ? <Spinner /> : list.length === 0 ? <Empty icon={Users} title="No other public teams" text="You're already in every public team." /> : (
        <div className="team-grid">
          {list.map((t) => (
            <div key={t.id} className="team-card">
              <span className="team-badge lg" style={{ background: t.color }}>{t.name.slice(0, 2).toUpperCase()}</span>
              <b>{t.name}</b><small className="muted">{t.description || `${t.member_count} members`}</small>
              <button className="btn primary sm" onClick={() => join(t)}>Join</button>
            </div>
          ))}
        </div>
      )}
    </Modal>
  )
}

function CreateChannel({ team, onClose, onDone }) {
  const { toast, user } = useApp()
  const [f, setF] = useState({ name: '', description: '', is_private: false })
  const [sel, setSel] = useState([])
  const save = async () => { try { onDone(await post(`/api/teams/${team.id}/channels`, { ...f, member_ids: sel })) } catch (e) { toast(e.message, 'error') } }
  return (
    <Modal title={`Add a channel to ${team.name}`} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!f.name.trim()} onClick={save}>Create</button></>}>
      <div className="stack">
        <Field label="Channel name"><input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Announcements" /></Field>
        <Field label="Description (optional)"><input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Toggle label="Private — only specific team members can see it" checked={f.is_private} onChange={(v) => setF({ ...f, is_private: v })} />
        {f.is_private && <PeoplePicker selected={sel} onChange={setSel} exclude={[user.id]} placeholder="Add team members" />}
      </div>
    </Modal>
  )
}

function EditChannel({ ch, onClose, onDone }) {
  const [f, setF] = useState({ name: ch.name, description: ch.description || '' })
  const { toast } = useApp()
  const save = async () => { try { await patch(`/api/channels/${ch.id}`, f); onDone() } catch (e) { toast(e.message, 'error') } }
  return (
    <Modal title="Edit channel" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save}>Save</button></>}>
      <div className="stack">
        <Field label="Channel name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Description"><input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      </div>
    </Modal>
  )
}

function ManageTeam({ id, onClose }) {
  const { user, toast } = useApp()
  const nav = useNavigate()
  const [t, setT] = useState(null)
  const [tab, setTab] = useState('members')
  const [sel, setSel] = useState([])
  const [f, setF] = useState(null)
  const load = useCallback(() => get(`/api/teams/${id}`).then((x) => { setT(x); setF({ name: x.name, description: x.description || '', visibility: x.visibility }) }), [id])
  useEffect(() => { load() }, [load])
  if (!t) return <Modal title="Manage team" onClose={onClose}><Spinner /></Modal>
  const owner = t.my_role === 'owner' || user.role === 'admin'
  const act = (p) => p.then(load).catch((e) => toast(e.message, 'error'))
  return (
    <Modal title={`Manage ${t.name}`} onClose={onClose} width={640}>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'members', label: `Members (${t.members.length})` }, ...(owner ? [{ value: 'add', label: 'Add members' }, { value: 'settings', label: 'Settings' }] : [])]} />
      {tab === 'members' && (
        <div className="table-list">
          {t.members.map((m) => (
            <div key={m.id} className="table-row">
              <Avatar user={m} size={32} showPresence /><b className="grow">{m.name}</b>
              <span className="tag">{m.team_role === 'owner' ? 'Owner' : 'Member'}</span>
              {owner && m.id !== user.id && (
                <Menu trigger={<button className="icon-btn"><MoreHorizontal size={16} /></button>}>
                  <button onClick={() => act(patch(`/api/teams/${id}/members/${m.id}`, { role: m.team_role === 'owner' ? 'member' : 'owner' }))}>{m.team_role === 'owner' ? 'Make member' : 'Make owner'}</button>
                  <button className="danger" onClick={() => act(del(`/api/teams/${id}/members/${m.id}`))}>Remove from team</button>
                </Menu>
              )}
            </div>
          ))}
        </div>
      )}
      {tab === 'add' && (
        <div className="stack">
          <PeoplePicker selected={sel} onChange={setSel} exclude={t.members.map((m) => m.id)} />
          <button className="btn primary" disabled={!sel.length} onClick={() => act(post(`/api/teams/${id}/members`, { user_ids: sel })).then(() => { setSel([]); setTab('members') })}>Add {sel.length || ''} to team</button>
        </div>
      )}
      {tab === 'settings' && f && (
        <div className="stack">
          <Field label="Team name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="Description"><textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          <Toggle label="Private team" checked={f.visibility === 'private'} onChange={(v) => setF({ ...f, visibility: v ? 'private' : 'public' })} />
          <div className="row between">
            <button className="btn danger-outline" onClick={() => { if (window.confirm('Archive this team? Members will no longer see it.')) act(patch(`/api/teams/${id}`, { archived: true })).then(onClose) }}><Archive size={15} /> Archive team</button>
            <div className="row gap-sm">
              {owner && <button className="btn danger-outline" onClick={async () => {
                if (!window.confirm(`Delete ${t.name}? This permanently removes the team, channels, and their messages.`)) return
                try { await del(`/api/teams/${id}`); onClose(); nav('/app/teams'); toast('Team deleted.') } catch (e) { toast(e.message, 'error') }
              }}><Trash2 size={15} /> Delete team</button>}
              <button className="btn primary" onClick={() => act(patch(`/api/teams/${id}`, f)).then(() => toast('Team updated.'))}>Save changes</button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  )
}
