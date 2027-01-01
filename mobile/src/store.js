import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { AppState, DeviceEventEmitter, Platform } from 'react-native'
import { io } from 'socket.io-client'
import * as Notifications from 'expo-notifications'
import * as Device from 'expo-device'
import Constants from 'expo-constants'
import { get, getServer, getToken, loadSaved, post, setToken } from './api'

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowAlert: true, shouldPlaySound: true, shouldSetBadge: true }),
})

const Ctx = createContext(null)
export const useApp = () => useContext(Ctx)

async function registerPush() {
  try {
    if (!Device.isDevice) return
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', { name: 'Messages', importance: Notifications.AndroidImportance.HIGH, vibrationPattern: [0, 200, 120, 200] })
      await Notifications.setNotificationChannelAsync('calls', { name: 'Calls', importance: Notifications.AndroidImportance.MAX, vibrationPattern: [0, 600, 400, 600, 400, 600] })
    }
    let { status } = await Notifications.getPermissionsAsync()
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status
    if (status !== 'granted') return
    const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId
    const tok = (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data
    await post('/api/auth/push-token', { token: tok })
  } catch { /* push is optional */ }
}

export function AppProvider({ children }) {
  const [session, setSession] = useState(null)
  const [booting, setBooting] = useState(true)
  const [people, setPeople] = useState({})
  const [badges, setBadges] = useState({ activity: 0, chat: 0, teams: 0 })
  const [incomingCall, setIncomingCall] = useState(null)
  const sock = useRef(null)
  const listeners = useRef({})

  const on = useCallback((ev, fn) => {
    (listeners.current[ev] ||= new Set()).add(fn)
    return () => listeners.current[ev].delete(fn)
  }, [])
  const fire = (ev, d) => (listeners.current[ev] || []).forEach((f) => f(d))

  const refreshBadges = useCallback(() => get('/api/badges').then((b) => {
    setBadges(b)
    Notifications.setBadgeCountAsync((b.activity || 0) + (b.chat || 0)).catch(() => {})
  }).catch(() => {}), [])
  const refreshPeople = useCallback(() => get('/api/people').then((l) => setPeople(Object.fromEntries(l.map((p) => [p.id, p])))).catch(() => {}), [])

  useEffect(() => {
    loadSaved().then(async ({ server, token }) => {
      if (server && token) {
        try { const d = await get('/api/auth/me'); setSession({ user: d.user, tenant: d.tenant }) } catch { await setToken('') }
      }
    }).finally(() => setBooting(false))
  }, [])

  useEffect(() => {
    if (!session) return
    refreshPeople(); refreshBadges(); registerPush()
    const s = io(getServer(), { auth: { token: getToken() }, transports: ['websocket'] })
    sock.current = s
    ;['message:new', 'message:update', 'typing', 'teams:changed', 'conversations:changed', 'meetings:changed', 'notification', 'read']
      .forEach((ev) => s.on(ev, (d) => {
        fire(ev, d)
        if (ev !== 'typing') refreshBadges()
        if (ev === 'message:new' && d.conversation_id && d.sender?.id !== session.user.id) {
          post(`/api/messages/${d.id}/delivered`).catch(() => {})
        }
      }))
    s.on('presence', (d) => setPeople((p) => (p[d.user_id] ? { ...p, [d.user_id]: { ...p[d.user_id], presence: d.presence, status_message: d.status_message } } : p)))
    s.on('call:incoming', setIncomingCall)
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') { if (!s.connected) s.connect(); refreshBadges() }
    })
    return () => { sub.remove(); s.disconnect() }
  }, [session]) // eslint-disable-line react-hooks/exhaustive-deps

  const login = useCallback(async (data) => { await setToken(data.token); setSession({ user: data.user, tenant: data.tenant }) }, [])
  const logout = useCallback(async () => {
    try { await post('/api/auth/push-token', { token: '' }) } catch { /* ignore */ }
    await setToken(''); sock.current && sock.current.disconnect(); setSession(null)
  }, [])
  const emit = useCallback((ev, d) => sock.current && sock.current.emit(ev, d), [])
  const refreshAll = useCallback(() => Promise.all([refreshPeople(), refreshBadges()]).then(() => { DeviceEventEmitter.emit('app:refresh') }), [refreshPeople, refreshBadges])
  const markRead = useCallback((t) => post('/api/read', t).then(refreshBadges).catch(() => {}), [refreshBadges])
  const updateUser = useCallback((u) => setSession((x) => ({ ...x, user: { ...x.user, ...u } })), [])

  const value = useMemo(() => ({
    session, user: session && session.user, tenant: session && session.tenant, booting, login, logout, people,
    badges, refreshBadges, refreshAll, on, emit, markRead, updateUser, incomingCall, setIncomingCall,
  }), [session, booting, login, logout, people, badges, refreshBadges, refreshAll, on, emit, markRead, updateUser, incomingCall])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}