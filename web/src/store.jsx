import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { io } from 'socket.io-client'
import { API_BASE, get, getToken, post, setToken } from './api'
import { notifySystem } from './util'

const Ctx = createContext(null)
export const useApp = () => useContext(Ctx)

export function AppProvider({ children }) {
  const [session, setSession] = useState(null) // {user, tenant}
  const [booting, setBooting] = useState(true)
  const [people, setPeople] = useState({})
  const peopleRef = useRef({})
  peopleRef.current = people
  const [badges, setBadges] = useState({ activity: 0, chat: 0, teams: 0 })
  const [toasts, setToasts] = useState([])
  const [connected, setConnected] = useState(true)
  const socketRef = useRef(null)
  const listeners = useRef({})
  const [incomingCall, setIncomingCall] = useState(null)
  const [activeCall, setActiveCall] = useState(null)
  const [callMinimized, setCallMinimized] = useState(false)
  const [lobby, setLobby] = useState([])

  const toast = useCallback((text, kind = 'info') => {
    const id = Math.random().toString(36).slice(2)
    setToasts((t) => [...t, { id, text, kind }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200)
  }, [])

  const on = useCallback((event, fn) => {
    (listeners.current[event] ||= new Set()).add(fn)
    return () => listeners.current[event].delete(fn)
  }, [])
  const fire = (event, data) => (listeners.current[event] || []).forEach((fn) => fn(data))

  // presence events that arrive while the people list is still loading must not be lost
  const presenceLog = useRef([])
  const refreshPeople = useCallback(async () => {
    const started = Date.now()
    const list = await get('/api/people')
    const map = Object.fromEntries(list.map((p) => [p.id, p]))
    presenceLog.current.filter((e) => e.at >= started).forEach((d) => {
      if (map[d.user_id]) map[d.user_id] = { ...map[d.user_id], presence: d.presence, status_message: d.status_message }
    })
    setPeople(map)
  }, [])
  const refreshBadges = useCallback(async () => {
    try { setBadges(await get('/api/badges')) } catch { /* ignore */ }
  }, [])
  const refreshAll = useCallback(async () => {
    await Promise.all([refreshPeople(), refreshBadges()])
    fire('app:refresh')
  }, [refreshPeople, refreshBadges])

  const login = useCallback((data) => {
    setToken(data.token)
    setSession({ user: data.user, tenant: data.tenant })
  }, [])

  const logout = useCallback(() => {
    setToken(null)
    socketRef.current && socketRef.current.disconnect()
    setSession(null)
    setIncomingCall(null)
    setActiveCall(null)
    setCallMinimized(false)
  }, [])

  // restore session
  useEffect(() => {
    const t = getToken()
    if (!t) { setBooting(false); return }
    get('/api/auth/me')
      .then((d) => setSession({ user: d.user, tenant: d.tenant }))
      .catch(() => setToken(null))
      .finally(() => setBooting(false))
    const out = () => setSession(null)
    window.addEventListener('ackord:logout', out)
    return () => window.removeEventListener('ackord:logout', out)
  }, [])

  // socket + initial data
  useEffect(() => {
    if (!session) return
    refreshPeople(); refreshBadges()
    const s = io(API_BASE || undefined, { auth: { token: getToken() }, transports: ['websocket', 'polling'] })
    socketRef.current = s
    s.on('connect', () => setConnected(true))
    s.on('disconnect', () => setConnected(false))
    const forward = ['message:new', 'message:update', 'typing', 'teams:changed', 'conversations:changed',
      'meetings:changed', 'meeting:ended', 'read', 'meeting:active', 'call:declined', 'lobby:resolved']
    forward.forEach((ev) => s.on(ev, (d) => fire(ev, d)))
    s.on('presence', (d) => {
      presenceLog.current = [...presenceLog.current.filter((e) => Date.now() - e.at < 60000), { ...d, at: Date.now() }]
      if (d.user_id && !Object.prototype.hasOwnProperty.call(peopleRef.current, d.user_id)) refreshPeople()
      setPeople((p) => (p[d.user_id] ? { ...p, [d.user_id]: { ...p[d.user_id], presence: d.presence, status_message: d.status_message } } : p))
      fire('presence', d)
    })
    s.on('notification', (n) => {
      fire('notification', n)
      setBadges((b) => ({ ...b, activity: b.activity + 1 }))
      notifySystem(n.title, n.body)
      window.ackordDesktop && window.ackordDesktop.flash()
    })
    s.on('message:new', (m) => {
      if (m.sender && m.sender.id !== session.user.id) {
        refreshBadges()
        if (m.conversation_id) post(`/api/messages/${m.id}/delivered`).catch(() => {})
        if (m.conversation_id && m.kind !== 'system') notifySystem(m.sender.name, m.body || 'Sent a file')
      }
    })
    s.on('read', () => refreshBadges())
    s.on('call:incoming', (c) => { setIncomingCall(c); notifySystem('Incoming call', `${c.caller.name} is calling you`) })
    s.on('lobby:request', (r) => { setLobby((l) => [...l.filter((x) => x.request_id !== r.request_id), r]); notifySystem('Someone is waiting', `${r.name} wants to join ${r.meeting_title}`) })
    s.on('lobby:resolved', (r) => setLobby((l) => l.filter((x) => x.request_id !== r.request_id)))
    s.on('tenant', (t) => setSession((sv) => sv && { ...sv, tenant: t }))

    // desktop idle -> away
    let idleTimer
    const markActive = () => {
      clearTimeout(idleTimer)
      if (s.__away) { s.__away = false; s.emit('away', { away: false }) }
      idleTimer = setTimeout(() => { s.__away = true; s.emit('away', { away: true }) }, 10 * 60 * 1000)
    }
    ;['mousemove', 'keydown', 'focus'].forEach((e) => window.addEventListener(e, markActive))
    markActive()
    if ('Notification' in window && Notification.permission === 'default') {
      setTimeout(() => Notification.requestPermission().catch(() => {}), 3000)
    }
    return () => {
      ;['mousemove', 'keydown', 'focus'].forEach((e) => window.removeEventListener(e, markActive))
      clearTimeout(idleTimer)
      s.disconnect()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session && session.user.id])

  // desktop app integration (unread badge, idle -> Away)
  useEffect(() => {
    const d = window.ackordDesktop
    if (d) d.setBadge((badges.activity || 0) + (badges.chat || 0))
  }, [badges])
  useEffect(() => {
    const d = window.ackordDesktop
    if (!d || !session) return
    d.onIdle((idle) => socketRef.current && socketRef.current.emit('away', { away: idle }))
  }, [session])

  // brand colour
  useEffect(() => {
    const c = (session && session.tenant.brand_color) || '#4F46E5'
    document.documentElement.style.setProperty('--brand', c)
  }, [session])

  const emit = useCallback((ev, data) => socketRef.current && socketRef.current.emit(ev, data), [])
  const updateUser = useCallback((u) => setSession((s) => ({ ...s, user: { ...s.user, ...u } })), [])

  const markRead = useCallback(async (target) => {
    try { await post('/api/read', target); refreshBadges() } catch { /* ignore */ }
  }, [refreshBadges])

  const value = useMemo(() => ({
    session, user: session && session.user, tenant: session && session.tenant, booting, login, logout,
    people, refreshPeople, badges, refreshBadges, refreshAll, setBadges, toast, toasts, on, emit, connected,
    updateUser, markRead, incomingCall, setIncomingCall, activeCall, setActiveCall, callMinimized, setCallMinimized,
    lobby, setLobby,
  }), [session, booting, login, logout, people, refreshPeople, badges, refreshBadges, refreshAll, toast, toasts, on, emit,
    connected, updateUser, markRead, incomingCall, activeCall, callMinimized, lobby])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
