import { Fragment, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  Paperclip, Send, Smile, AtSign, Bookmark, Pencil, Trash2, Pin, Reply, MoreHorizontal, CheckCheck,
  FileText, FileImage, FileVideo, FileSpreadsheet, FileArchive, Presentation, Download, Forward, Video, AlertCircle, X, Check,
  Phone,
} from 'lucide-react'
import { del, downloadFile, fileUrl, get, patch, post, uploadFile } from '../api'
import { useApp } from '../store'
import { bytes, fileKind, timeFull, timeShort, copyText } from '../util'
import { Avatar, Menu, Modal, Spinner } from './ui'

export const QUICK_EMOJI = ['👍', '❤️', '😂', '😮', '😢', '🙏']
const EMOJI = ['😀', '😄', '😊', '😉', '😍', '🤩', '😎', '🤔', '😅', '😂', '🙂', '🙃', '😴', '😢', '😮', '😡',
  '👍', '👎', '👏', '🙌', '🙏', '💪', '👌', '✌️', '🤝', '👋', '❤️', '🔥', '🎉', '✅', '❌', '⭐', '💡', '📌', '🚀', '☕']

// ---------- safe text rendering (bold, italic, code, links, mentions) ----------
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function inline(text, keyBase, names) {
  const out = []
  const mention = names.length ? `@(?:Everyone|${names.map(esc).join('|')})` : '@Everyone'
  const re = new RegExp(`(\\*\\*[^*]+\\*\\*|\`[^\`]+\`|\\b_[^_]+_\\b|https?:\\/\\/[^\\s]+|${mention})`, 'g')
  let last = 0, m, i = 0
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const t = m[0]
    const k = `${keyBase}-${i++}`
    if (t.startsWith('**')) out.push(<strong key={k}>{t.slice(2, -2)}</strong>)
    else if (t.startsWith('`')) out.push(<code key={k}>{t.slice(1, -1)}</code>)
    else if (t.startsWith('_')) out.push(<em key={k}>{t.slice(1, -1)}</em>)
    else if (t.startsWith('http')) out.push(<a key={k} href={t} target="_blank" rel="noreferrer">{t}</a>)
    else if (t.startsWith('@')) out.push(<span key={k} className="mention">{t}</span>)
    else out.push(t)
    last = m.index + t.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

export function MessageText({ text }) {
  const { people } = useApp()
  if (!text) return null
  const names = Object.values(people).map((p) => p.name).sort((a, b) => b.length - a.length)
  const clean = text.replace(/\n?\[meeting:\d+\]/g, '')
  const parts = clean.split(/```/)
  return (
    <div className="msg-text">
      {parts.map((p, i) => i % 2 === 1
        ? <pre key={i}><code>{p.replace(/^\n/, '')}</code></pre>
        : p.split('\n').map((line, j, arr) => <Fragment key={`${i}-${j}`}>{inline(line, `${i}-${j}`, names)}{j < arr.length - 1 && <br />}</Fragment>))}
    </div>
  )
}

const KIND_ICON = { image: FileImage, video: FileVideo, pdf: FileText, doc: FileText, sheet: FileSpreadsheet, slides: Presentation, zip: FileArchive, file: FileText }

function ForwardMessageModal({ message, onClose }) {
  const { toast, user } = useApp()
  const [conversations, setConversations] = useState(null)
  const [filter, setFilter] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [sending, setSending] = useState(false)
  const visible = (conversations || []).filter((conversation) =>
    conversation.title.toLowerCase().includes(filter.toLowerCase()))

  useEffect(() => {
    get('/api/conversations').then(setConversations).catch((error) => {
      toast(error.message, 'error')
      setConversations([])
    })
  }, [toast])

  const forward = async () => {
    if (!selectedId || sending) return
    setSending(true)
    try {
      await post(`/api/messages/${message.id}/forward`, { conversation_id: selectedId })
      toast('Message forwarded.')
      onClose()
    } catch (error) {
      toast(error.message, 'error')
    } finally {
      setSending(false)
    }
  }

  return (
    <Modal title="Forward message" onClose={onClose} footer={
      <>
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!selectedId || sending} onClick={forward}>
          {sending ? 'Forwarding…' : 'Forward'}
        </button>
      </>
    }>
      <input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Find a chat" aria-label="Find a chat" />
      <div className="forward-chat-list">
        {conversations === null ? <Spinner label="Loading chats…" /> : visible.length ? visible.map((conversation) => {
          const other = conversation.members.find((member) => member.id !== user.id) || conversation.members[0]
          return (
            <button key={conversation.id} type="button"
              className={`forward-chat-option ${selectedId === conversation.id ? 'selected' : ''}`}
              onClick={() => setSelectedId(conversation.id)}>
              {conversation.kind === 'dm' ? <Avatar user={other} size={32} />
                : <span className="avatar group" style={{ width: 32, height: 32 }}>G</span>}
              <span className="ellipsis">{conversation.title}</span>
            </button>
          )
        }) : <p className="muted">No chats found.</p>}
      </div>
    </Modal>
  )
}

export function FileChip({ f }) {
  const { toast } = useApp()
  const [downloading, setDownloading] = useState(false)
  const [downloaded, setDownloaded] = useState(false)
  const k = fileKind(f.mime, f.filename)
  const Icon = KIND_ICON[k]
  if (k === 'image') {
    return (
      <a className="file-image" href={fileUrl(f.id, true)} target="_blank" rel="noreferrer">
        <img src={fileUrl(f.id, true)} alt={f.filename} loading="lazy" />
      </a>
    )
  }
  return (
    <div className={`file-chip k-${k}`}>
      <Icon size={22} />
      <div className="grow">
        <a href={fileUrl(f.id, true)} target="_blank" rel="noreferrer" className="file-name">{f.filename}</a>
        <small>{bytes(f.size)}</small>
      </div>
      <button className="icon-btn" type="button" disabled={downloading} title={downloaded ? 'Downloaded' : 'Download'}
        aria-label={downloaded ? `${f.filename} downloaded` : `Download ${f.filename}`}
        onClick={async () => {
          setDownloading(true)
          try {
            await downloadFile(f.id, f.filename)
            setDownloaded(true)
          } catch (e) {
            toast(e.message, 'error')
          } finally {
            setDownloading(false)
          }
        }}>
        {downloaded ? <Check size={16} /> : <Download size={16} />}
      </button>
    </div>
  )
}

export function MeetingCard({ id }) {
  const [m, setM] = useState(null)
  const nav = useNavigate()
  const location = useLocation()
  const { on } = useApp()
  useEffect(() => { get(`/api/meetings/${id}`).then(setM).catch(() => {}) }, [id])
  useEffect(() => on('meeting:ended', (event) => {
    if (String(event.meeting_id) === String(id)) setM((current) => current && { ...current, end_at: event.end_at })
  }), [id, on])
  if (!m) return null
  const ended = m.is_call && Boolean(m.end_at)
  return (
    <div className="meeting-card">
      <div className="meeting-card-icon">{m.is_call ? <Phone size={18} /> : <Video size={18} />}</div>
      <div className="grow">
        <b>{m.title}</b>
        <small>{ended ? 'Ended' : m.is_instant || m.is_call ? 'Started ' + timeShort(m.start_at) : timeFull(m.start_at)}</small>
      </div>
      {ended
        ? <button className="btn sm" disabled>Ended</button>
        : <button className="btn primary sm" onClick={() => nav(`/app/meet/${m.id}`, { state: { returnTo: location.pathname + location.search } })}>Join</button>}
    </div>
  )
}

// ---------- single message ----------
export function MessageItem({ m, compact = false, onReply, canThread = false, bubble = false }) {
  const { user, toast, tenant, people } = useApp()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(m.body)
  const [openReaction, setOpenReaction] = useState(null)
  const [saved, setSaved] = useState(Boolean(m.saved))
  const [forwardOpen, setForwardOpen] = useState(false)
  const mine = m.sender && m.sender.id === user.id
  const meetingIds = [...(m.body || '').matchAll(/\[meeting:(\d+)\]/g)].map((x) => x[1])
  const readBy = m.read_by || []
  const deliveredBy = m.delivered_by || []
  const read = readBy.length > 0
  const delivered = read || deliveredBy.length > 0
  const status = mine && (
    <small className={`message-status ${read ? 'read' : ''}`}
      title={read ? `Seen by ${readBy.map((p) => p.name).join(', ')}` : delivered ? 'Delivered' : 'Sent'}>
      {delivered ? <CheckCheck size={14} /> : <Check size={14} />}
    </small>
  )

  useEffect(() => { setSaved(Boolean(m.saved)) }, [m.saved])

  const react = async (emoji, remove = false) => {
    try { await post(`/api/messages/${m.id}/react`, { emoji, remove }); return true } catch (e) { toast(e.message, 'error'); return false }
  }
  const save = async () => {
    try {
      const r = await post(`/api/messages/${m.id}/save`)
      setSaved(r.saved)
      toast(r.saved ? 'Saved. Find it under your profile › Saved.' : 'Removed from saved.')
    } catch (e) { toast(e.message, 'error') }
  }
  const pin = () => post(`/api/messages/${m.id}/pin`).catch((e) => toast(e.message, 'error'))
  const downloadMessage = async () => {
    try {
      if (m.files?.length) {
        for (const file of m.files) await downloadFile(file.id, file.filename)
      } else {
        const content = [m.subject, (m.body || '').replace(/\n?\[meeting:\d+\]/g, '')].filter(Boolean).join('\n\n')
        const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }))
        const link = document.createElement('a')
        link.href = url
        link.download = `message-${m.id}.txt`
        document.body.appendChild(link)
        link.click()
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
      toast(m.files?.length ? 'Message files downloaded.' : 'Message downloaded.')
    } catch (error) {
      toast(error.message, 'error')
    }
  }
  const remove = async () => {
    if (!window.confirm('Delete this message?')) return
    del(`/api/messages/${m.id}`).catch((e) => toast(e.message, 'error'))
  }
  const saveEdit = async () => {
    try { await patch(`/api/messages/${m.id}`, { body: draft }); setEditing(false) } catch (e) { toast(e.message, 'error') }
  }

  if (m.kind === 'system') {
    return (
      <div className="msg-system">
        <MessageText text={m.body} />
        {meetingIds.map((id) => <MeetingCard key={id} id={id} />)}
      </div>
    )
  }

  return (
    <div className={`msg ${compact ? 'compact' : ''} ${bubble ? 'bubble' : ''} ${bubble && mine ? 'mine' : ''} ${m.important ? 'important' : ''}`} id={`msg-${m.id}`}>
      {!(bubble && mine) && <Avatar user={m.sender} size={compact ? 26 : 34} />}
      <div className="msg-main">
        <div className="msg-head">
          {!(bubble && mine) && <b>{m.sender.name}</b>}
          {!bubble && <span className="muted" title={timeFull(m.created_at)}>{timeShort(m.created_at)}</span>}
          {m.edited && !m.deleted && <span className="muted">Edited</span>}
          {saved && <small className="saved-indicator" title="Saved"><Bookmark size={12} /> Saved</small>}
          {m.pinned && <span className="tag"><Pin size={11} /> Pinned</span>}
          {m.important && <span className="tag danger"><AlertCircle size={11} /> Important</span>}
          {!bubble && status}
        </div>
        <div className="msg-content">
          {m.subject && <div className="msg-subject">{m.subject}</div>}
          {m.deleted ? <div className="muted italic">This message has been deleted.</div>
            : editing ? (
              <div className="edit-box">
                <textarea value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus rows={3}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveEdit() } if (e.key === 'Escape') setEditing(false) }} />
                <div className="row gap-sm"><button className="btn sm" onClick={() => setEditing(false)}>Cancel</button><button className="btn primary sm" onClick={saveEdit}>Save</button></div>
              </div>
            ) : <MessageText text={m.body} />}
          {m.kind === 'call' && meetingIds.map((id) => <MeetingCard key={id} id={id} />)}
          {m.files && m.files.length > 0 && <div className="files">{m.files.map((f) => <FileChip key={f.id} f={f} />)}</div>}
        </div>
        {bubble && (
          <div className={`msg-meta ${mine ? 'mine' : ''}`}>
            <span className="muted" title={timeFull(m.created_at)}>{timeShort(m.created_at)}</span>
            {status}
          </div>
        )}
        {m.reactions && m.reactions.length > 0 && (
          <div className="reactions">
            {m.reactions.map((r) => (
              <div key={r.emoji} className="reaction-wrap">
                <button
                  type="button"
                  className={`reaction ${r.user_ids.includes(user.id) ? 'mine' : ''}`}
                  onClick={() => setOpenReaction(openReaction === r.emoji ? null : r.emoji)}
                  onMouseEnter={() => setOpenReaction(r.emoji)}
                  onMouseLeave={() => setOpenReaction((v) => v === r.emoji ? null : v)}
                  aria-expanded={openReaction === r.emoji}
                >
                  {r.emoji} <span>{r.count}</span>
                </button>
                {openReaction === r.emoji && (
                  <div className="reaction-details" onMouseEnter={() => setOpenReaction(r.emoji)} onMouseLeave={() => setOpenReaction(null)}>
                    <b>{r.emoji} {r.count} reaction{r.count === 1 ? '' : 's'}</b>
                    {(r.users || r.user_ids.map((id) => people[id])).filter(Boolean).map((person) => (
                      <span key={person.id}>
                        <Avatar user={person} size={22} />
                        {person.name}
                      </span>
                    ))}
                    {r.user_ids.includes(user.id) && (
                      <button type="button" className="reaction-remove" onClick={async () => {
                        if (await react(r.emoji, true)) setOpenReaction(null)
                      }}>Remove your reaction</button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      {!m.deleted && !editing && (
        <div className="msg-actions">
          {QUICK_EMOJI.slice(0, 4).map((e) => <button key={e} onClick={() => react(e)} title="React">{e}</button>)}
          {canThread && onReply && <button onClick={onReply} title="Reply"><Reply size={15} /></button>}
          <Menu portal trigger={<button title="More"><MoreHorizontal size={15} /></button>}>
            {QUICK_EMOJI.slice(4).map((e) => <button key={e} onClick={() => react(e)}><span className="menu-emoji">{e}</span>React</button>)}
            <button onClick={save}><Bookmark size={15} /> {saved ? 'Unsave' : 'Save'}</button>
            <button onClick={pin}><Pin size={15} /> {m.pinned ? 'Unpin' : 'Pin'}</button>
            <button onClick={() => { copyText(m.body || '').then((ok) => toast(ok ? 'Copied.' : 'Couldn\u2019t copy automatically \u2014 select the text and press Ctrl+C.', ok ? 'info' : 'error')) }}><FileText size={15} /> Copy text</button>
            <button onClick={downloadMessage}><Download size={15} /> Download</button>
            <button onClick={() => setForwardOpen(true)}><Forward size={15} /> Forward</button>
            {mine && <button onClick={() => { setDraft(m.body); setEditing(true) }}><Pencil size={15} /> Edit</button>}
            {(mine || user.role === 'admin') && (tenant.allow_message_delete || user.role === 'admin') &&
              <button className="danger" onClick={remove}><Trash2 size={15} /> Delete</button>}
          </Menu>
        </div>
      )}
      {forwardOpen && <ForwardMessageModal message={m} onClose={() => setForwardOpen(false)} />}
    </div>
  )
}

// ---------- composer ----------
export function Composer({ target, placeholder = 'Type a message', members, parentId, onSent, allowSubject = false, autoFocus = false, compact = false }) {
  const { people, toast, emit } = useApp()
  const [text, setText] = useState('')
  const [subject, setSubject] = useState('')
  const [showSubject, setShowSubject] = useState(false)
  const [important, setImportant] = useState(false)
  const [files, setFiles] = useState([])
  const [uploading, setUploading] = useState(null)
  const [mentions, setMentions] = useState([])
  const [mentionQ, setMentionQ] = useState(null)
  const [emojiOpen, setEmojiOpen] = useState(false)
  const [sending, setSending] = useState(false)
  const ta = useRef(null)
  const fileRef = useRef(null)
  const lastTyping = useRef(0)

  useEffect(() => { if (autoFocus && ta.current) ta.current.focus() }, [autoFocus])
  useEffect(() => {
    if (!ta.current) return
    ta.current.style.height = 'auto'
    ta.current.style.height = Math.min(ta.current.scrollHeight, 220) + 'px'
  }, [text])

  const pool = (members || Object.keys(people).map(Number)).map((id) => people[id]).filter(Boolean)
  const suggestions = mentionQ !== null
    ? [{ id: 'all', name: 'Everyone' }, ...pool].filter((p) => p.name.toLowerCase().startsWith(mentionQ.toLowerCase()) ||
      p.name.toLowerCase().includes(' ' + mentionQ.toLowerCase())).slice(0, 6)
    : []

  const onChange = (e) => {
    const v = e.target.value
    setText(v)
    const pos = e.target.selectionStart
    const before = v.slice(0, pos)
    const m = before.match(/(^|\s)@([\w.]{0,20})$/)
    setMentionQ(m ? m[2] : null)
    const nowT = Date.now()
    if (nowT - lastTyping.current > 2500) { lastTyping.current = nowT; emit('typing', { ...target, parent_id: parentId }) }
  }

  const pickMention = (p) => {
    const pos = ta.current.selectionStart
    const before = text.slice(0, pos).replace(/@([\w.]{0,20})$/, `@${p.name} `)
    setText(before + text.slice(pos))
    setMentions((x) => [...new Set([...x, p.id])])
    setMentionQ(null)
    setTimeout(() => ta.current.focus(), 0)
  }

  const addFiles = async (list) => {
    for (const f of list) {
      try {
        setUploading({ name: f.name, pct: 0 })
        const up = await uploadFile(f, target, (pct) => setUploading({ name: f.name, pct }))
        setFiles((x) => [...x, up])
      } catch (e) { toast(e.message, 'error') }
    }
    setUploading(null)
  }

  const send = async () => {
    if (sending || (!text.trim() && files.length === 0)) return
    setSending(true)
    const path = target.channel_id ? `/api/channels/${target.channel_id}/messages` : `/api/conversations/${target.conversation_id}/messages`
    try {
      const m = await post(path, {
        body: text, parent_id: parentId, file_ids: files.map((f) => f.id),
        mention_ids: mentions.filter((id) => id === 'all' ? text.includes('@Everyone') : text.includes('@' + (people[id] || {}).name)),
        subject: showSubject ? subject : undefined, important,
      })
      setText(''); setSubject(''); setFiles([]); setMentions([]); setImportant(false); setShowSubject(false)
      onSent && onSent(m)
    } catch (e) { toast(e.message, 'error') } finally { setSending(false) }
  }

  const onKey = (e) => {
    if (suggestions.length && (e.key === 'Enter' || e.key === 'Tab')) { e.preventDefault(); pickMention(suggestions[0]); return }
    if (e.key === 'Escape') setMentionQ(null)
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() }
  }

  return (
    <div className={`composer ${compact ? 'compact' : ''}`}
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles([...e.dataTransfer.files]) }}>
      {suggestions.length > 0 && (
        <div className="mention-pop">
          {suggestions.map((p) => (
            <button key={p.id} onMouseDown={(e) => { e.preventDefault(); pickMention(p) }}>
              {p.id === 'all' ? <span className="avatar" style={{ width: 24, height: 24, background: '#64748B', fontSize: 11 }}>@</span> : <Avatar user={p} size={24} />}
              {p.name}{p.id === 'all' && <small className="muted">notify everyone here</small>}
            </button>
          ))}
        </div>
      )}
      {allowSubject && showSubject && (
        <input className="subject-input" placeholder="Add a subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
      )}
      {important && <div className="important-flag"><AlertCircle size={14} /> Marked as important <button onClick={() => setImportant(false)}><X size={12} /></button></div>}
      <textarea ref={ta} rows={1} value={text} onChange={onChange} onKeyDown={onKey} placeholder={placeholder}
        spellCheck={false} autoCorrect="off" autoCapitalize="off"
        onPaste={(e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); addFiles(f) } }} />
      {(files.length > 0 || uploading) && (
        <div className="pending-files">
          {files.map((f) => (
            <span key={f.id} className="chip"><Paperclip size={12} />{f.filename}
              <button onClick={() => setFiles((x) => x.filter((y) => y.id !== f.id))}><X size={12} /></button></span>
          ))}
          {uploading && <span className="chip">Uploading {uploading.name}… {uploading.pct}%</span>}
        </div>
      )}
      <div className="composer-bar">
        <div className="row">
          <button className="icon-btn" title="Attach file" onClick={() => fileRef.current.click()}><Paperclip size={18} /></button>
          <input ref={fileRef} type="file" multiple hidden onChange={(e) => { addFiles([...e.target.files]); e.target.value = '' }} />
          <div className="menu-wrap">
            <button className="icon-btn" title="Emoji" onClick={() => setEmojiOpen((o) => !o)}><Smile size={18} /></button>
            {emojiOpen && (
              <div className="emoji-pop" onMouseLeave={() => setEmojiOpen(false)}>
                {EMOJI.map((e) => <button key={e} onClick={() => { setText((t) => t + e); setEmojiOpen(false); ta.current.focus() }}>{e}</button>)}
              </div>
            )}
          </div>
          <button className="icon-btn" title="Mention someone" onClick={() => { setText((t) => t + (t && !t.endsWith(' ') ? ' @' : '@')); setMentionQ(''); ta.current.focus() }}><AtSign size={18} /></button>
          <button className={`icon-btn ${important ? 'active' : ''}`} title="Mark as important" onClick={() => setImportant((x) => !x)}><AlertCircle size={18} /></button>
          {allowSubject && <button className={`icon-btn text ${showSubject ? 'active' : ''}`} onClick={() => setShowSubject((x) => !x)}>Subject</button>}
        </div>
        <button className="btn primary send" onClick={send} disabled={sending || (!text.trim() && !files.length)} title="Send (Enter)"><Send size={16} /></button>
      </div>
    </div>
  )
}

export function TypingLine({ names }) {
  if (!names.length) return <div className="typing-line" />
  return <div className="typing-line">{names.slice(0, 2).join(' and ')}{names.length > 2 ? ' and others' : ''} {names.length > 1 ? 'are' : 'is'} typing…</div>
}

export function useTyping(match) {
  const { on } = useApp()
  const [map, setMap] = useState({})
  useEffect(() => on('typing', (t) => {
    if (!match(t)) return
    setMap((m) => ({ ...m, [t.user_id]: { name: t.name, at: Date.now() } }))
  }), [on, match])
  useEffect(() => {
    const i = setInterval(() => setMap((m) => {
      const n = Object.fromEntries(Object.entries(m).filter(([, v]) => Date.now() - v.at < 4000))
      return Object.keys(n).length === Object.keys(m).length ? m : n
    }), 1500)
    return () => clearInterval(i)
  }, [])
  return Object.values(map).map((v) => v.name)
}
