import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Plus, Video, Copy, Download, CalendarDays, X, Check, HelpCircle } from 'lucide-react'
import { get, patch, post, fileUrl, getToken, API_BASE } from '../api'
import { useApp } from '../store'
import { Avatar, Field, Modal, PeoplePicker, Spinner } from '../components/ui'
import { localToUtcIso, timeFull, toDateInput, toTimeInput, copyText } from '../util'

const HOUR = 52

function startOfWeek(d) {
  const x = new Date(d); x.setHours(0, 0, 0, 0)
  const day = (x.getDay() + 6) % 7
  x.setDate(x.getDate() - day)
  return x
}

export function ScheduleModal({ onClose, onDone, channel, initialStart, initialAttendees = [] }) {
  const { toast, user } = useApp()
  const start = initialStart || (() => { const d = new Date(); d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0); return d })()
  const end = new Date(start.getTime() + 30 * 60000)
  const [f, setF] = useState({ title: '', date: toDateInput(start), start: toTimeInput(start), end: toTimeInput(end), description: '', emails: '' })
  const [sel, setSel] = useState(initialAttendees)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try {
      const m = await post('/api/meetings', {
        title: f.title, description: f.description, attendee_ids: sel, channel_id: channel ? channel.id : undefined,
        start_at: localToUtcIso(f.date, f.start), end_at: localToUtcIso(f.date, f.end),
        emails: f.emails.split(/[,;\s]+/).filter(Boolean),
      })
      toast('Meeting scheduled. Invitations sent.')
      onDone(m)
    } catch (e) { toast(e.message, 'error') } finally { setBusy(false) }
  }
  return (
    <Modal title="New meeting" onClose={onClose} width={640}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!f.title.trim() || busy} onClick={save}>{busy ? 'Sending…' : 'Send invite'}</button></>}>
      <div className="stack">
        <Field label="Title"><input autoFocus value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Weekly sync" /></Field>
        <div className="grid3">
          <Field label="Date"><input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="Starts"><input type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></Field>
          <Field label="Ends"><input type="time" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} /></Field>
        </div>
        {channel && <div className="info-box">This meeting will be posted in <b>{channel.team.name} › {channel.name}</b>. Everyone in the channel can join.</div>}
        <Field label="Invite people"><PeoplePicker selected={sel} onChange={setSel} exclude={[user.id]} placeholder="Add people from your organisation" showSelectAll /></Field>
        <Field label="Invite guests by email (optional)" hint="Separate with commas. Guests join from the link without an account.">
          <input value={f.emails} onChange={(e) => setF({ ...f, emails: e.target.value })} placeholder="client@company.com" />
        </Field>
        <Field label="Details (optional)"><textarea rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Agenda, notes…" /></Field>
      </div>
    </Modal>
  )
}

export function MeetingDetails({ id, onClose, onChanged }) {
  const { user, toast } = useApp()
  const nav = useNavigate()
  const location = useLocation()
  const [m, setM] = useState(null)
  useEffect(() => { get(`/api/meetings/${id}`).then(setM).catch((e) => { toast(e.message, 'error'); onClose() }) }, [id, toast, onClose])
  if (!m) return <Modal title="Meeting" onClose={onClose}><Spinner /></Modal>
  const respond = async (response) => { setM(await post(`/api/meetings/${id}/respond`, { response })); onChanged && onChanged() }
  const cancel = async () => { if (!window.confirm('Cancel this meeting for everyone?')) return; await patch(`/api/meetings/${id}`, { cancelled: true }); onChanged && onChanged(); onClose() }
  const organiser = m.organizer.id === user.id
  return (
    <Modal title={m.title} onClose={onClose} width={560}
      footer={<>
        {organiser && <button className="btn danger-outline" onClick={cancel}>Cancel meeting</button>}
        <span className="grow" />
        {!organiser && m.my_response === 'accepted' && <button className="btn" onClick={onClose}>Done</button>}
        <button className="btn primary" onClick={() => nav(`/app/meet/${m.id}?video=1`, { state: { returnTo: location.pathname + location.search } })}><Video size={16} /> Join</button>
      </>}>
      <div className="stack">
        <div className="row gap"><CalendarDays size={18} className="muted" /><span>{timeFull(m.start_at)} – {new Date(m.end_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span></div>
        {m.channel && <div className="muted">Channel meeting in {m.channel.team} › {m.channel.name}</div>}
        <div className="row gap-sm">
          <button className="btn sm" onClick={() => { copyText(m.join_url).then((ok) => toast(ok ? 'Meeting link copied.' : 'Couldn\u2019t copy automatically \u2014 select the text and press Ctrl+C.', ok ? 'info' : 'error')) }}><Copy size={14} /> Copy link</button>
          <a className="btn sm" href={`${API_BASE}/api/meetings/${m.id}/ics?t=${encodeURIComponent(getToken())}`}><Download size={14} /> Add to Outlook / Google</a>
        </div>
        {!organiser && m.my_response !== null && (
          <div className="rsvp">
            <span className="muted">Your response:</span>
            {[['accepted', 'Accept', Check], ['tentative', 'Tentative', HelpCircle], ['declined', 'Decline', X]].map(([v, l, I]) => (
              <button key={v} className={`btn sm ${m.my_response === v ? 'primary' : ''}`} onClick={() => respond(v)}><I size={14} /> {l}</button>
            ))}
          </div>
        )}
        {m.description && <div className="desc">{m.description}</div>}
        <div>
          <h4>People ({m.attendees.length})</h4>
          <div className="table-list">
            {m.attendees.map((a, i) => (
              <div key={a.id || a.email || i} className="table-row">
                <Avatar user={a} size={28} /><span className="grow">{a.name}{a.id === m.organizer.id && <small className="muted"> · Organiser</small>}</span>
                <span className={`tag r-${a.response}`}>{{ accepted: 'Accepted', tentative: 'Tentative', declined: 'Declined', none: 'No response' }[a.response]}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  )
}

export default function Calendar() {
  const { on } = useApp()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const [week, setWeek] = useState(() => startOfWeek(new Date()))
  const [selectedDate, setSelectedDate] = useState(() => new Date())
  const [view, setView] = useState('week')
  const [items, setItems] = useState(null)
  const [sideItems, setSideItems] = useState([])
  const [newOpen, setNewOpen] = useState(null)
  const detail = params.get('m')
  const gridRef = useRef(null)
  const days = view === 'day'
    ? [new Date(week)]
    : [...Array(7)].map((_, i) => { const d = new Date(week); d.setDate(d.getDate() + i); return d })
  const mobile = window.innerWidth < 760

  const load = useCallback(() => {
    let from = new Date(week)
    const to = view === 'month'
      ? (() => {
        const first = new Date(week.getFullYear(), week.getMonth(), 1)
        const gridStart = startOfWeek(first)
        const monthDays = new Date(week.getFullYear(), week.getMonth() + 1, 0).getDate()
        const cellCount = Math.ceil(((first.getDay() + 6) % 7 + monthDays) / 7) * 7
        from = gridStart
        return new Date(gridStart.getTime() + cellCount * 86400000)
      })()
      : view === 'day'
        ? new Date(week.getFullYear(), week.getMonth(), week.getDate() + 1)
        : new Date(week.getTime() + 7 * 86400000)
    const now = new Date()
    const sideFrom = new Date(now); sideFrom.setDate(sideFrom.getDate() - 7)
    const sideTo = new Date(now); sideTo.setDate(sideTo.getDate() + 30)
    const query = (start, end) => `/api/meetings?from=${start.toISOString().replace('Z', '')}&to=${end.toISOString().replace('Z', '')}`
    get(query(from, to)).then(setItems).catch(() => setItems([]))
    get(query(sideFrom, sideTo)).then(setSideItems).catch(() => setSideItems([]))
  }, [week, view])
  useEffect(() => { load() }, [load])
  useEffect(() => on('meetings:changed', load), [on, load])
  useLayoutEffect(() => { if (gridRef.current) gridRef.current.scrollTop = HOUR * 7.5 }, [items === null])

  const title = view === 'month'
    ? week.toLocaleDateString([], { month: 'long', year: 'numeric' })
    : view === 'day'
      ? week.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })
      : `${days[0].toLocaleDateString([], { day: 'numeric', month: 'short' })} – ${days[6].toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}`
  const shift = (n) => {
    const x = new Date(week)
    if (view === 'month') { x.setDate(1); x.setMonth(x.getMonth() + n) }
    else x.setDate(x.getDate() + n * (view === 'day' ? 1 : 7))
    setWeek(x)
    setSelectedDate(x)
  }
  const today = new Date().toDateString()
  const selectedItems = (items || []).filter((m) => new Date(m.start_at).toDateString() === selectedDate.toDateString())
    .sort((a, b) => new Date(a.start_at) - new Date(b.start_at))
  const now = new Date()
  const weekEnd = new Date(now); weekEnd.setDate(weekEnd.getDate() + 7)
  const upcoming = sideItems.filter((m) => new Date(m.start_at) >= now && new Date(m.start_at) <= weekEnd)
    .sort((a, b) => new Date(a.start_at) - new Date(b.start_at)).slice(0, 4)
  const recent = sideItems.filter((m) => new Date(m.start_at) < now).sort((a, b) => new Date(b.start_at) - new Date(a.start_at)).slice(0, 3)
  const openDetails = (m) => {
    const date = new Date(m.start_at)
    setSelectedDate(date)
    setWeek(view === 'week' ? startOfWeek(date) : date)
    setParams({ m: m.id })
  }
  const quickSchedule = () => {
    const start = new Date(selectedDate)
    const current = new Date()
    if (start.toDateString() === current.toDateString()) {
      start.setHours(current.getHours(), current.getMinutes(), 0, 0)
      start.setMinutes(Math.ceil(start.getMinutes() / 30) * 30)
    } else start.setHours(9, 0, 0, 0)
    setNewOpen({ start })
  }
  const monthStart = new Date(week.getFullYear(), week.getMonth(), 1)
  const monthOffset = (monthStart.getDay() + 6) % 7
  const monthCellCount = Math.ceil((monthOffset + new Date(week.getFullYear(), week.getMonth() + 1, 0).getDate()) / 7) * 7

  return (
    <div className="page calendar">
      <div className="calendar-layout">
        <section className="calendar-main">
          <div className="page-head calendar-page-head">
            <div className="row gap">
              <h2>Calendar</h2>
              <button className="btn sm" onClick={() => {
                const now = new Date()
                setWeek(view === 'week' ? startOfWeek(now) : now)
                setSelectedDate(now)
              }}>Today</button>
              <button className="icon-btn" onClick={() => shift(-1)} aria-label={`Previous ${view}`}><ChevronLeft size={18} /></button>
              <button className="icon-btn" onClick={() => shift(1)} aria-label={`Next ${view}`}><ChevronRight size={18} /></button>
              <span className="muted">{title}</span>
            </div>
            <div className="row gap-sm">
              <div className="calendar-view-switch" aria-label="Calendar view">
                {[['day', 'Day'], ['week', 'Week'], ['month', 'Month']].map(([value, label]) => (
                  <button key={value} type="button" className={view === value ? 'active' : ''} onClick={() => {
                    setView(value)
                    setWeek(value === 'week' ? startOfWeek(selectedDate) : selectedDate)
                  }}>{label}</button>
                ))}
              </div>
              <button className="btn primary" onClick={quickSchedule}><Plus size={16} /> New meeting</button>
            </div>
          </div>
          {items === null ? <Spinner /> : (
            view === 'month' ? (
              <div className="month-calendar">
                <div className="month-head">
                  {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label) => <div key={label}>{label}</div>)}
                </div>
                <div className="month-grid" style={{ gridTemplateRows: `repeat(${monthCellCount / 7}, minmax(0, 1fr))` }}>
                  {[...Array(monthCellCount)].map((_, i) => {
                    const d = new Date(monthStart)
                    d.setDate(1 - monthOffset + i)
                    const dayItems = items.filter((m) => new Date(m.start_at).toDateString() === d.toDateString())
                    const outside = d.getMonth() !== week.getMonth()
                    const selected = d.toDateString() === selectedDate.toDateString()
                    return (
                      <div key={d.toISOString()} className={`month-cell ${outside ? 'outside' : ''} ${selected ? 'selected' : ''}`}>
                        <button type="button" className={`month-date ${d.toDateString() === today ? 'today' : ''}`}
                          onClick={() => { setWeek(d); setSelectedDate(d) }}
                          aria-label={d.toLocaleDateString([], { dateStyle: 'full' })}>
                          {d.getDate()}
                        </button>
                        <div className="month-events">
                          {dayItems.slice(0, 3).map((m) => (
                            <button key={m.id} className={`month-event r-${m.my_response}`} onClick={() => openDetails(m)}>
                              <b>{m.title}</b>
                              <small>{new Date(m.start_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small>
                            </button>
                          ))}
                          {dayItems.length > 3 && <small className="month-more">+{dayItems.length - 3} more</small>}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : mobile ? (
              <div className="agenda">
                {days.map((d) => {
                  const list = items.filter((m) => new Date(m.start_at).toDateString() === d.toDateString())
                  return (
                    <div key={d.toISOString()} className={`agenda-day ${d.toDateString() === selectedDate.toDateString() ? 'selected' : ''}`}>
                      <button className={d.toDateString() === today ? 'brand-text' : ''} onClick={() => setSelectedDate(d)}>
                        {d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' })}
                      </button>
                      {list.length === 0 ? <small className="muted">No meetings</small> : list.map((m) => (
                        <button key={m.id} className={`agenda-item r-${m.my_response}`} onClick={() => openDetails(m)}>
                          <b>{m.title}</b><small>{new Date(m.start_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small>
                        </button>
                      ))}
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="week">
                <div className="week-scroll" ref={gridRef}>
                  <div className="week-head">
                    <div className="gutter" />
                    {days.map((d) => (
                      <button key={d.toISOString()} className={`day-head ${d.toDateString() === today ? 'today' : ''} ${d.toDateString() === selectedDate.toDateString() ? 'selected' : ''}`}
                        onClick={() => setSelectedDate(d)}>
                        <b>{d.getDate()}</b><span>{d.toLocaleDateString([], { weekday: 'short' })}</span>
                      </button>
                    ))}
                  </div>
                  <div className="week-grid">
                    <div className="gutter">{[...Array(24)].map((_, h) => <div key={h} className="hour-label" style={{ height: HOUR }}>{h === 0 ? '' : new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' })}</div>)}</div>
                    {days.map((d) => (
                      <div key={d.toISOString()} className={`day-col ${d.toDateString() === selectedDate.toDateString() ? 'selected' : ''}`} style={{ height: HOUR * 24 }}
                        onClick={() => setSelectedDate(d)}
                        onDoubleClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); const h = Math.floor((e.clientY - r.top) / HOUR * 2) / 2; const s = new Date(d); s.setHours(Math.floor(h), (h % 1) * 60); setNewOpen({ start: s }) }}>
                        {[...Array(24)].map((_, h) => <div key={h} className="hour-line" style={{ top: h * HOUR }} />)}
                        {items.filter((m) => new Date(m.start_at).toDateString() === d.toDateString()).map((m) => {
                          const s = new Date(m.start_at), e = new Date(m.end_at)
                          const top = (s.getHours() + s.getMinutes() / 60) * HOUR
                          const h = Math.max(22, ((e - s) / 3600000) * HOUR - 2)
                          return (
                            <button key={m.id} className={`event r-${m.my_response}`} style={{ top, height: h }} onClick={(event) => { event.stopPropagation(); openDetails(m) }}>
                              <b>{m.title}</b><small>{s.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small>
                            </button>
                          )
                        })}
                        {d.toDateString() === today && <div className="now-line" style={{ top: (new Date().getHours() + new Date().getMinutes() / 60) * HOUR }} />}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )
          )}
        </section>
        <aside className="calendar-sidebar">
            <header className="calendar-sidebar-head">
              <div className="row between">
                <h3>{selectedDate.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })}</h3>
                {selectedDate.toDateString() === today && <span className="calendar-today-tag">Today</span>}
              </div>
              <small className="muted">{selectedItems.length} {selectedItems.length === 1 ? 'meeting' : 'meetings'} scheduled</small>
            </header>
            <div className="calendar-sidebar-scroll">
              <div className="selected-meetings">
                {selectedItems.length === 0 ? <p className="muted">No meetings scheduled for this date.</p> : selectedItems.map((m) => (
                  <article key={m.id} className={`calendar-meeting-card r-${m.my_response}`}>
                    <b>{m.title}</b>
                    <small>{new Date(m.start_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} – {new Date(m.end_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small>
                    <div className="calendar-attendees">
                      {(m.attendees || []).slice(0, 4).map((person, i) => <Avatar key={person.id || person.email || i} user={person} size={26} />)}
                      {m.attendees?.length > 4 && <span>+{m.attendees.length - 4}</span>}
                    </div>
                    <div className="calendar-meeting-actions">
                      <button className="btn primary sm" onClick={() => nav(`/app/meet/${m.id}?video=1`, { state: { returnTo: location.pathname + location.search } })}><Video size={14} /> Join Meeting</button>
                      <button className="btn sm" onClick={() => openDetails(m)}>Details</button>
                    </div>
                  </article>
                ))}
              </div>
              <section className="calendar-side-section">
                <h4>Upcoming This Week</h4>
                {upcoming.length ? upcoming.map((m) => (
                  <button key={m.id} className="calendar-side-event" onClick={() => openDetails(m)}>
                    <span className="calendar-event-dot" />
                    <span><b>{m.title}</b><small>{new Date(m.start_at).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} · {new Date(m.start_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small></span>
                  </button>
                )) : <small className="muted">No upcoming meetings.</small>}
              </section>
              <section className="calendar-side-section">
                <h4>Recent Events</h4>
                {recent.length ? recent.map((m) => (
                  <button key={m.id} className="calendar-side-event" onClick={() => openDetails(m)}>
                    <span className="calendar-event-dot past" />
                    <span><b>{m.title}</b><small>{new Date(m.start_at).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} · {new Date(m.start_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small></span>
                  </button>
                )) : <small className="muted">No recent events.</small>}
              </section>
            </div>
        </aside>
      </div>
      {newOpen && <ScheduleModal initialStart={newOpen.start} onClose={() => setNewOpen(null)} onDone={() => { setNewOpen(null); load() }} />}
      {detail && <MeetingDetails id={detail} onClose={() => setParams({})} onChanged={load} />}
    </div>
  )
}

export { fileUrl }
