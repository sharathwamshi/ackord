import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AtSign, Reply, Heart, Users, CalendarDays, Bell, Phone, CheckCheck } from 'lucide-react'
import { get, post } from '../api'
import { useApp } from '../store'
import { timeShort } from '../util'
import { Avatar, Empty, Spinner } from '../components/ui'

const ICON = { mention: AtSign, reply: Reply, reaction: Heart, team: Users, meeting: CalendarDays, call: Phone }

export function openLink(nav, link) {
  if (!link) return
  const p = link.split(':')
  if (p[0] === 'channel') nav(`/app/teams/c/${p[1]}${p[3] ? `?msg=${p[3]}` : ''}`)
  else if (p[0] === 'conv') nav(`/app/chat/${p[1]}`)
  else if (p[0] === 'meeting') nav(`/app/calendar?m=${p[1]}`)
  else if (p[0] === 'team') nav('/app/teams')
  else if (p[0] === 'call') nav(`/app/meet/${p[1]}`)
}

export default function Activity() {
  const { on, setBadges, toast } = useApp()
  const nav = useNavigate()
  const [list, setList] = useState(null)
  const [filter, setFilter] = useState('all')
  const [error, setError] = useState('')
  const [markingAll, setMarkingAll] = useState(false)
  const load = useCallback(async () => {
    setError('')
    setList(null)
    try {
      setList(await get('/api/notifications'))
    } catch (e) {
      setError(e.message || 'Could not load activity. Please try again.')
    }
  }, [])
  useEffect(() => { load() }, [load])
  useEffect(() => on('notification', load), [on, load])
  const markAll = async () => {
    if (markingAll) return
    setMarkingAll(true)
    try {
      await post('/api/notifications/read')
      setBadges((b) => ({ ...b, activity: 0 }))
      await load()
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setMarkingAll(false)
    }
  }
  const open = async (n) => {
    if (!n.read) {
      try {
        await post('/api/notifications/read', { ids: [n.id] })
        setList((current) => current?.map((item) => item.id === n.id ? { ...item, read: true } : item))
        setBadges((b) => ({ ...b, activity: Math.max(0, b.activity - 1) }))
      } catch (e) {
        toast(e.message, 'error')
      }
    }
    openLink(nav, n.link)
  }
  const shown = (list || []).filter((n) => filter === 'all' || (filter === 'unread' ? !n.read : n.kind === filter))
  return (
    <div className="page narrow">
      <div className="page-head">
        <h2>Activity</h2>
        <div className="row gap-sm">
          <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter">
            <option value="all">All</option><option value="unread">Unread</option><option value="mention">Mentions</option>
            <option value="reply">Replies</option><option value="reaction">Reactions</option><option value="meeting">Meetings</option>
          </select>
          <button className="btn sm" onClick={markAll} disabled={markingAll}>
            <CheckCheck size={14} /> {markingAll ? 'Marking…' : 'Mark all read'}
          </button>
        </div>
      </div>
      <div className="scroll">
        {error ? (
          <div className="form-error activity-error" role="alert">
            <span>{error}</span>
            <button className="btn sm" onClick={load}>Try again</button>
          </div>
        ) : list === null ? <Spinner /> : shown.length === 0
          ? <Empty icon={Bell} title="You're all caught up" text="Mentions, replies, reactions and invitations show up here." />
          : shown.map((n) => {
            const I = ICON[n.kind] || Bell
            return (
              <button key={n.id} className={`activity-row ${n.read ? '' : 'unread'}`} onClick={() => open(n)}>
                <span className="act-avatar">{n.actor ? <Avatar user={n.actor} size={38} /> : <span className="avatar" style={{ width: 38, height: 38, background: '#64748B' }}><I size={16} /></span>}<i className={`act-kind k-${n.kind}`}><I size={11} /></i></span>
                <span className="grow"><b>{n.title}</b>{n.body && <small className="ellipsis2">{n.body}</small>}</span>
                <small className="muted">{timeShort(n.created_at)}</small>
              </button>
            )
          })}
      </div>
    </div>
  )
}
