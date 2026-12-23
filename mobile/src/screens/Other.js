import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, DeviceEventEmitter, FlatList, Linking, PermissionsAndroid, Platform, Pressable, ScrollView, SectionList, Text, View } from 'react-native'
import { WebView } from 'react-native-webview'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useFocusEffect } from '@react-navigation/native'
import { fileUrl, get, getServer, getToken, patch, post } from '../api'
import { useApp } from '../store'
import { usePull } from '../pull'
import { Avatar, Button, C, Empty, Input, Loading, PRESENCE, s, timeShort } from '../ui'
import { startCall } from './Chat'

export function openLink(navigation, link) {
  if (!link) return
  const p = link.split(':')
  if (p[0] === 'channel') navigation.navigate('TeamsTab', { screen: 'Channel', params: { id: Number(p[1]), title: 'Channel', team: '' } })
  else if (p[0] === 'conv') navigation.navigate('ChatTab', { screen: 'Conversation', params: { id: Number(p[1]) } })
  else if (p[0] === 'meeting') navigation.navigate('CalendarTab', { screen: 'MeetingDetail', params: { id: Number(p[1]) } })
  else if (p[0] === 'call') navigation.navigate('Meeting', { id: Number(p[1]), video: true })
}

// ---------- Activity ----------
export function Activity({ navigation }) {
  const { on, refreshBadges, refreshAll } = useApp()
  const [list, setList] = useState(null)
  const load = useCallback(() => get('/api/notifications').then(setList).catch(() => setList((l) => l || [])), [])
  const pull = usePull(async () => { await load(); await refreshAll() })
  useEffect(() => { const sub = DeviceEventEmitter.addListener('app:refresh', load); return () => sub.remove() }, [load])
  useFocusEffect(useCallback(() => { load() }, [load]))
  useEffect(() => on('notification', load), [on, load])
  if (list === null) return <Loading />
  return (
    <FlatList style={{ backgroundColor: C.bg }} data={list} keyExtractor={(n) => String(n.id)}
      refreshControl={pull}
      ListHeaderComponent={list.some((n) => !n.read) ? <Pressable onPress={async () => { await post('/api/notifications/read'); load(); refreshBadges() }} style={{ padding: 12, alignItems: 'flex-end' }}><Text style={{ color: C.brand, fontWeight: '600' }}>Mark all as read</Text></Pressable> : null}
      ListEmptyComponent={<Empty title="You're all caught up" text="Mentions, replies, reactions and invitations show up here." />}
      renderItem={({ item: n }) => (
        <Pressable style={[s.listRow, !n.read && { backgroundColor: C.brandSoft }]} onPress={() => { if (!n.read) post('/api/notifications/read', { ids: [n.id] }).then(refreshBadges); openLink(navigation, n.link) }}>
          {n.actor ? <Avatar user={n.actor} size={40} /> : <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#64748B' }} />}
          <View style={{ flex: 1 }}>
            <Text style={[s.title, { fontWeight: n.read ? '500' : '700' }]}>{n.title}</Text>
            {n.body ? <Text style={s.sub} numberOfLines={2}>{n.body}</Text> : null}
          </View>
          <Text style={s.sub}>{timeShort(n.created_at)}</Text>
        </Pressable>
      )} />
  )
}

// ---------- Calendar ----------
export function CalendarList({ navigation }) {
  const { on, refreshAll } = useApp()
  const [items, setItems] = useState(null)
  const load = useCallback(() => {
    const from = new Date(); from.setHours(0, 0, 0, 0)
    const to = new Date(from); to.setDate(to.getDate() + 30)
    get(`/api/meetings?from=${from.toISOString().replace('Z', '')}&to=${to.toISOString().replace('Z', '')}`).then(setItems).catch(() => setItems([]))
  }, [])
  const pull = usePull(async () => { load(); await refreshAll() })
  useEffect(() => { const sub = DeviceEventEmitter.addListener('app:refresh', load); return () => sub.remove() }, [load])
  useFocusEffect(useCallback(() => { load() }, [load]))
  useEffect(() => on('meetings:changed', load), [on, load])
  if (items === null) return <Loading />
  const groups = {}
  items.forEach((m) => { const k = new Date(m.start_at).toDateString(); (groups[k] ||= []).push(m) })
  const sections = Object.entries(groups).map(([k, data]) => ({ title: new Date(k).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }), data }))
  return (
    <SectionList style={{ backgroundColor: C.bg }} sections={sections} keyExtractor={(m) => String(m.id)}
      refreshControl={pull}
      ListEmptyComponent={<Empty title="No meetings in the next 30 days" text="Schedule meetings from the web or desktop app." />}
      renderSectionHeader={({ section }) => <Text style={{ paddingHorizontal: 16, paddingTop: 18, paddingBottom: 6, fontWeight: '700', color: C.text2 }}>{section.title}</Text>}
      renderItem={({ item: m }) => (
        <Pressable onPress={() => navigation.navigate('MeetingDetail', { id: m.id })} style={{ backgroundColor: '#fff', marginHorizontal: 12, marginBottom: 8, borderRadius: 10, borderLeftWidth: 4, borderLeftColor: C.brand, padding: 12 }}>
          <Text style={s.title}>{m.title}</Text>
          <Text style={s.sub}>{new Date(m.start_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} – {new Date(m.end_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · {m.organizer.name}</Text>
        </Pressable>
      )} />
  )
}

export function MeetingDetail({ route, navigation }) {
  const { user } = useApp()
  const [m, setM] = useState(null)
  useEffect(() => { get(`/api/meetings/${route.params.id}`).then(setM).catch((e) => { Alert.alert(e.message); navigation.goBack() }) }, [route.params.id, navigation])
  if (!m) return <Loading />
  const respond = async (r) => setM(await post(`/api/meetings/${m.id}/respond`, { response: r }))
  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text style={{ fontSize: 22, fontWeight: '700', color: C.text }}>{m.title}</Text>
      <Text style={{ color: C.text2 }}>{new Date(m.start_at).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} – {new Date(m.end_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</Text>
      <Button title="Join meeting" onPress={() => navigation.navigate('Meeting', { id: m.id, video: true })} />
      {m.organizer.id !== user.id && m.my_response !== null && (
        <View style={[s.row, { gap: 8 }]}>
          {[['accepted', 'Accept'], ['tentative', 'Tentative'], ['declined', 'Decline']].map(([v, l]) => (
            <Button key={v} small title={l} kind={m.my_response === v ? 'primary' : 'plain'} onPress={() => respond(v)} style={{ flex: 1 }} />
          ))}
        </View>
      )}
      {m.description ? <Text style={{ backgroundColor: '#fff', padding: 12, borderRadius: 10, color: C.text }}>{m.description}</Text> : null}
      <Text style={s.label}>People ({m.attendees.length})</Text>
      {m.attendees.map((a, i) => (
        <View key={a.id || a.email || i} style={[s.row, { gap: 10, backgroundColor: '#fff', padding: 10, borderRadius: 10 }]}>
          <Avatar user={a} size={30} /><Text style={{ flex: 1, color: C.text }}>{a.name}</Text>
          <Text style={s.sub}>{{ accepted: 'Accepted', tentative: 'Tentative', declined: 'Declined', none: 'No response' }[a.response]}</Text>
        </View>
      ))}
    </ScrollView>
  )
}

// ---------- Meeting (full LiveKit UI from the web app, inside a WebView) ----------
export function Meeting({ route, navigation }) {
  const { id, video } = route.params
  const insets = useSafeAreaInsets()
  const server = getServer()
  // Ask Android for camera + microphone first, so the call page can show the video box and hear you.
  const [ready, setReady] = useState(Platform.OS !== 'android')
  useEffect(() => {
    if (Platform.OS !== 'android') return
    PermissionsAndroid.requestMultiple([PermissionsAndroid.PERMISSIONS.CAMERA, PermissionsAndroid.PERMISSIONS.RECORD_AUDIO])
      .catch(() => {}).finally(() => setReady(true))
  }, [])
  const inject = `try{localStorage.setItem('ackord.token', ${JSON.stringify(getToken())})}catch(e){}; true;`
  const fixCss = `
    (function(){
      var st = document.createElement('style');
      st.innerHTML = '.prejoin-card input, .prejoin-card select, .lk-prejoin input, .lk-username-input, .meeting-wrap input, .meeting-wrap textarea, .meeting-wrap select, .lk-chat-form-input, .lk-form-control { background:#2b2d36 !important; color:#ffffff !important; border:1px solid #3a3d4a !important; box-shadow:none !important; } .prejoin-card input:focus, .meeting-wrap input:focus, .lk-chat-form-input:focus { border-color:#6366f1 !important; } input::placeholder, textarea::placeholder { color:#9AA0B2 !important; } .meeting-bar { padding:0 8px !important; gap:6px !important; flex-wrap:nowrap !important; } .meeting-bar > * { flex-shrink:0 !important; } .meeting-bar > .row { flex:1 1 auto !important; flex-shrink:1 !important; min-width:0 !important; } .meeting-bar > .row > :first-child { display:none !important; } .meeting-bar > .row b { display:block !important; min-width:0 !important; white-space:nowrap !important; overflow:hidden !important; text-overflow:ellipsis !important; font-size:14px !important; } .meeting-bar .btn { white-space:nowrap !important; padding:0 8px !important; font-size:12px !important; } .meeting-bar .btn, .meeting-bar .btn:hover, .meeting-bar .btn:active, .meeting-bar .btn:focus, .btn.dark, .btn.dark:hover, .btn.dark:active, .btn.dark:focus { background:rgba(255,255,255,.12) !important; border-color:rgba(255,255,255,.25) !important; color:#ffffff !important; }';
      document.head.appendChild(st);
    })();
    true;
  `
  const audioFix = `
    (function(){
      if (window.__ackAudioFix) return; window.__ackAudioFix = true;
      var wake = function(){
        document.querySelectorAll('audio').forEach(function(a){
          try { a.muted = false; a.volume = 1; if (a.paused && a.srcObject) a.play().catch(function(){}) } catch(e){}
        })
      };
      setInterval(wake, 1500);
      ['touchstart','click'].forEach(function(ev){ document.addEventListener(ev, wake, true) });
    })();
    true;
  `
  if (!ready) return <View style={{ flex: 1, backgroundColor: '#111318' }} />
  return (
    <View style={{ flex: 1, backgroundColor: '#111318', paddingBottom: insets.bottom }}>
      <WebView source={{ uri: `${server}/app/meet/${id}?video=${video ? 1 : 0}` }}
        injectedJavaScriptBeforeContentLoaded={inject}
        injectedJavaScript={fixCss + audioFix}
        mediaPlaybackRequiresUserAction={false} allowsInlineMediaPlayback
        mediaCapturePermissionGrantType="grant" javaScriptEnabled domStorageEnabled
        onNavigationStateChange={(st) => { if (st.url && !st.url.includes('/app/meet/') && !st.loading) navigation.goBack() }}
        style={{ flex: 1, backgroundColor: '#111318' }} />
    </View>
  )
}

// ---------- More: profile, status, calls, files, assistant, sign out ----------
export function More({ navigation }) {
  const { user, tenant, logout, updateUser, refreshAll } = useApp()
  const pull = usePull(refreshAll)
  const setStatus = async (st) => { try { updateUser(await patch('/api/auth/me', { status: st })) } catch (e) { Alert.alert(e.message) } }
  const Row = ({ label, onPress, danger }) => (
    <Pressable style={s.listRow} onPress={onPress}><Text style={[s.title, { flex: 1, fontWeight: '500' }, danger && { color: C.danger }]}>{label}</Text><Text style={s.sub}>›</Text></Pressable>
  )
  return (
    <ScrollView style={{ backgroundColor: C.bg }} refreshControl={pull}>
      <View style={[s.row, { gap: 14, padding: 20, backgroundColor: '#fff' }]}>
        <Avatar user={user} size={56} presence={user.status} />
        <View style={{ flex: 1 }}><Text style={{ fontSize: 18, fontWeight: '700', color: C.text }}>{user.name}</Text><Text style={s.sub}>{user.email}</Text><Text style={s.sub}>{tenant.name}</Text></View>
      </View>
      <Text style={[s.label, { marginHorizontal: 16 }]}>Status</Text>
      <View style={{ backgroundColor: '#fff' }}>
        {['available', 'busy', 'dnd', 'brb', 'away'].map((st) => (
          <Pressable key={st} style={s.listRow} onPress={() => setStatus(st)}>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: PRESENCE[st][1] }} />
            <Text style={[s.title, { flex: 1, fontWeight: '500' }]}>{PRESENCE[st][0]}</Text>
            {user.status === st && <Text style={{ color: C.brand }}>✓</Text>}
          </Pressable>
        ))}
      </View>
      <Text style={[s.label, { marginHorizontal: 16 }]}>More</Text>
      <View style={{ backgroundColor: '#fff' }}>
        <Row label="Calls" onPress={() => navigation.navigate('Calls')} />
        <Row label="Files" onPress={() => navigation.navigate('Files')} />
        <Row label="Assistant" onPress={() => navigation.navigate('Assistant')} />
        <Row label="Edit profile" onPress={() => navigation.navigate('Profile')} />
        <Row label="Refresh app" onPress={() => DeviceEventEmitter.emit('app:restart')} />
        <Row label="Sign out" danger onPress={() => Alert.alert('Sign out?', undefined, [{ text: 'Cancel', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: logout }])} />
      </View>
      <Text style={[s.sub, { textAlign: 'center', margin: 24 }]}>Ackord by AcknowledgerFirst · {getServer().replace(/^https?:\/\//, '')}</Text>
    </ScrollView>
  )
}

export function Calls({ navigation }) {
  const { people, user, refreshAll } = useApp()
  const pull = usePull(refreshAll)
  const list = Object.values(people).filter((p) => p.id !== user.id).sort((a, b) => (a.presence === 'offline') - (b.presence === 'offline') || a.name.localeCompare(b.name))
  return (
    <FlatList style={{ backgroundColor: C.bg }} data={list} keyExtractor={(p) => String(p.id)} refreshControl={pull} renderItem={({ item: p }) => (
      <View style={s.listRow}>
        <Avatar user={p} size={40} presence={p.presence} />
        <View style={{ flex: 1 }}><Text style={s.title}>{p.name}</Text><Text style={s.sub}>{PRESENCE[p.presence] ? PRESENCE[p.presence][0] : ''}</Text></View>
        <Pressable onPress={() => startCall(navigation, { user_ids: [p.id], video: false })} style={{ padding: 8 }}><Text style={{ fontSize: 20 }}>📞</Text></Pressable>
        <Pressable onPress={() => startCall(navigation, { user_ids: [p.id], video: true })} style={{ padding: 8 }}><Text style={{ fontSize: 20 }}>📹</Text></Pressable>
      </View>
    )} />
  )
}

export function Files() {
  const [list, setList] = useState(null)
  const { refreshAll } = useApp()
  const load = useCallback(() => get('/api/files').then(setList).catch(() => setList((l) => l || [])), [])
  const pull = usePull(async () => { await load(); await refreshAll() })
  useEffect(() => { load() }, [load])
  useEffect(() => { const sub = DeviceEventEmitter.addListener('app:refresh', load); return () => sub.remove() }, [load])
  if (list === null) return <Loading />
  return (
    <FlatList style={{ backgroundColor: C.bg }} data={list} keyExtractor={(f) => String(f.id)}
      refreshControl={pull}
      ListEmptyComponent={<Empty title="No files yet" text="Files shared in chats and channels show up here." />}
      renderItem={({ item: f }) => (
        <Pressable style={s.listRow} onPress={() => Linking.openURL(fileUrl(f.id))}>
          <Text style={{ fontSize: 22 }}>📄</Text>
          <View style={{ flex: 1 }}><Text style={s.title} numberOfLines={1}>{f.filename}</Text><Text style={s.sub} numberOfLines={1}>{f.uploader} · {f.where} · {timeShort(f.created_at)}</Text></View>
        </Pressable>
      )} />
  )
}

export function Assistant() {
  const scrollRef = useRef(null)
  const [msgs, setMsgs] = useState([])
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const ask = async () => {
    if (!q.trim() || busy) return
    const next = [...msgs, { role: 'user', content: q.trim() }]
    setMsgs(next); setQ(''); setBusy(true)
    try { const r = await post('/api/ai/ask', { messages: next }); setMsgs([...next, { role: 'assistant', content: r.text }]) } catch (e) { setMsgs([...next, { role: 'assistant', content: '⚠️ ' + (e.message || 'The assistant could not respond. Please try again.') }]) } finally { setBusy(false) }
  }
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView ref={scrollRef} onContentSizeChange={() => scrollRef.current && scrollRef.current.scrollToEnd({ animated: true })} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 12, gap: 10 }}>
        {msgs.length === 0 && <Empty title="How can I help?" text="Ask me to write a message, plan a meeting agenda or explain something simply." />}
        {msgs.map((m, i) => (
          <View key={i} style={{ alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start', backgroundColor: m.role === 'user' ? C.brand : '#fff', borderRadius: 14, padding: 12, maxWidth: '88%' }}>
            <Text style={{ color: m.role === 'user' ? '#fff' : C.text, fontSize: 15, lineHeight: 21 }}>{m.content.replace(/\*\*/g, '')}</Text>
          </View>
        ))}
        {busy && <Text style={s.sub}>Thinking…</Text>}
      </ScrollView>
      <View style={[s.row, { gap: 8, padding: 10, backgroundColor: '#fff' }]}>
        <Input value={q} onChangeText={setQ} placeholder="Ask anything…" style={{ flex: 1 }} onSubmitEditing={ask} />
        <Button title="Send" onPress={ask} disabled={busy || !q.trim()} />
      </View>
    </View>
  )
}

export function Profile({ navigation }) {
  const { user, updateUser } = useApp()
  const [f, setF] = useState({ name: user.name, title: user.title || '', phone: user.phone || '', status_message: user.status_message || '' })
  const save = async () => { try { updateUser(await patch('/api/auth/me', f)); navigation.goBack() } catch (e) { Alert.alert(e.message) } }
  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 16 }}>
      {[['name', 'Full name'], ['title', 'Job title'], ['phone', 'Phone'], ['status_message', 'Status message']].map(([k, l]) => (
        <View key={k}><Text style={s.label}>{l}</Text><Input value={f[k]} onChangeText={(v) => setF({ ...f, [k]: v })} /></View>
      ))}
      <Button title="Save" onPress={save} style={{ marginTop: 20 }} />
    </ScrollView>
  )
}