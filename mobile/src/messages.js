import React, { useEffect, useRef, useState } from 'react'
import { Alert, Keyboard, Linking, Modal, Platform, Pressable, ScrollView, StatusBar, Text, TextInput, View } from 'react-native'
import * as DocumentPicker from 'expo-document-picker'
import * as ImagePicker from 'expo-image-picker'
import * as Clipboard from 'expo-clipboard'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { api, fileUrl, get, patch, post, upload } from './api'
import { useApp } from './store'
import { Avatar, C, s, timeShort } from './ui'

const QUICK = ['👍', '❤️', '😂', '😮', '😢', '🙏']
const EMOJI = ['😀', '😄', '😊', '😉', '😍', '🤩', '😎', '🤔', '😅', '😂', '🙂', '🙃', '😴', '😢', '😮', '😡',
  '👍', '👎', '👏', '🙌', '🙏', '💪', '👌', '✌️', '🤝', '👋', '❤️', '🔥', '🎉', '✅', '❌', '⭐', '💡', '📌', '🚀', '☕']

export function MessageText({ text, mine }) {
  const { people } = useApp()
  if (!text) return null
  const clean = text.replace(/\n?\[meeting:\d+\]/g, '').replace(/\*\*/g, '')
  const names = Object.values(people).map((p) => p.name).sort((a, b) => b.length - a.length)
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`(@(?:Everyone${names.length ? '|' + names.map(esc).join('|') : ''})|https?:\\/\\/\\S+)`, 'g')
  const parts = clean.split(re)
  return (
    <Text style={{ fontSize: 15, color: C.text, lineHeight: 21 }}>
      {parts.map((p, i) => {
        if (!p) return null
        if (p.startsWith('@') && re.test(p)) { re.lastIndex = 0; return <Text key={i} style={{ color: C.brand, fontWeight: '600' }}>{p}</Text> }
        re.lastIndex = 0
        if (/^https?:\/\//.test(p)) return <Text key={i} style={{ color: C.brand }} onPress={() => Linking.openURL(p)}>{p}</Text>
        return <Text key={i}>{p}</Text>
      })}
    </Text>
  )
}

export function MeetingCard({ id, navigation }) {
  const [m, setM] = useState(null)
  const ended = m?.state === 'ended'
  useEffect(() => {
    const load = () => get(`/api/meetings/${id}`).then(setM).catch(() => {})
    load()
    if (ended) return undefined
    const timer = setInterval(load, 10000)
    return () => clearInterval(timer)
  }, [id, ended])
  if (!m) return null
  return (
    <View style={[s.row, { backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 10, marginTop: 6, gap: 10, minWidth: 230, alignItems: 'center' }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.title} numberOfLines={2} ellipsizeMode="tail">{m.title}</Text>
        <Text style={s.sub}>{m.is_call ? 'Call' : timeShort(m.start_at)}</Text>
      </View>
      {ended ? <Text style={s.sub}>{m.is_call ? 'Call ended' : 'Meeting ended'}</Text> : (
        <Pressable onPress={() => navigation.navigate('Meeting', { id: m.id })} style={{ backgroundColor: C.brand, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 8 }}>
          <Text style={{ color: '#fff', fontWeight: '600' }}>{m.joined ? 'Rejoin' : 'Join now'}</Text>
        </Pressable>
      )}
    </View>
  )
}

// "Delete for me" hides messages on this phone only. Everyone else still sees them.
const HIDDEN_KEY = 'ackord.hidden'
let hidden = new Set()
const watchers = new Set()
const tell = () => watchers.forEach((f) => f())
AsyncStorage.getItem(HIDDEN_KEY).then((v) => { hidden = new Set([...hidden, ...JSON.parse(v || '[]')]); tell() }).catch(() => {})
function hideForMe(id) {
  hidden.add(id); tell()
  AsyncStorage.setItem(HIDDEN_KEY, JSON.stringify([...hidden])).catch(() => {})
}
function useHidden(id) {
  const [, redraw] = useState(0)
  useEffect(() => { const f = () => redraw((n) => n + 1); watchers.add(f); return () => watchers.delete(f) }, [])
  return hidden.has(id)
}

// The centred "Today", "Yesterday", "Tuesday" or date label between days.
export function DayLabel({ at }) {
  const d = new Date(at)
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5)
  const label = days === 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 7 ? d.toLocaleDateString([], { weekday: 'long' }) : d.toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' })
  return (
    <View style={{ alignItems: 'center', marginVertical: 8 }}>
      <Text style={{ fontSize: 12, fontWeight: '600', color: '#6B7280', backgroundColor: '#E6E8EF', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 3, overflow: 'hidden' }}>{label}</Text>
    </View>
  )
}

// WhatsApp-style menu shown when you hold a message.
function MessageActions({ m, mine, isAdmin, onReply, onClose }) {
  const insets = useSafeAreaInsets()
  const [mode, setMode] = useState('menu') // menu | edit | forward
  const [text, setText] = useState(m.body || '')
  const [chats, setChats] = useState([])
  const plain = (m.body || '').replace(/\n?\[meeting:\d+\]/g, '').replace(/\*\*/g, '')
  const files = m.files || []
  const run = async (action, done) => {
    onClose()
    try { await action(); if (done) Alert.alert(done) } catch (e) { Alert.alert(e.message) }
  }
  const forward = async () => {
    setMode('forward')
    try { setChats(await get('/api/conversations')) } catch (e) { Alert.alert(e.message) }
  }
  const remove = () => {
    onClose()
    Alert.alert('Delete for everyone?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => api(`/api/messages/${m.id}`, { method: 'DELETE' }).catch((e) => Alert.alert(e.message)) },
    ])
  }
  const items = m.deleted ? [['eye-off-outline', 'Delete for me', () => { onClose(); hideForMe(m.id) }, true]] : [
    onReply && ['arrow-undo-outline', 'Reply', () => { onClose(); onReply() }],
    ['bookmark-outline', 'Save', () => run(() => post(`/api/messages/${m.id}/save`), 'Saved list updated.')],
    ['pin-outline', m.pinned ? 'Unpin' : 'Pin', () => run(() => post(`/api/messages/${m.id}/pin`))],
    !!plain && ['copy-outline', 'Copy text', () => run(() => Clipboard.setStringAsync(plain))],
    files.length > 0 && ['download-outline', 'Download', () => run(async () => { for (const f of files) await Linking.openURL(fileUrl(f.id)) })],
    !!plain && ['arrow-redo-outline', 'Forward', forward],
    mine && !!plain && ['create-outline', 'Edit', () => setMode('edit')],
    ['eye-off-outline', 'Delete for me', () => { onClose(); hideForMe(m.id) }, true],
    !m.deleted && (mine || isAdmin) && ['trash-outline', 'Delete for everyone', remove, true],
  ].filter(Boolean)

  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,.4)', justifyContent: mode === 'edit' ? 'center' : 'flex-end' }} onPress={onClose}>
        <Pressable onPress={() => {}} style={{ backgroundColor: '#fff', borderRadius: 18, maxHeight: '80%', marginHorizontal: mode === 'edit' ? 20 : 0, paddingTop: 8, paddingBottom: mode === 'edit' ? 8 : Math.max(insets.bottom, 48) + 8 }}>
          {mode === 'menu' && (
            <ScrollView>
              {!m.deleted && <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 12, borderBottomWidth: 1, borderColor: C.line }}>
                {QUICK.map((e) => <Pressable key={e} accessibilityLabel={`React ${e}`} onPress={() => run(() => post(`/api/messages/${m.id}/react`, { emoji: e }))}><Text style={{ fontSize: 28 }}>{e}</Text></Pressable>)}
              </View>}
              {items.map(([icon, label, onPress, danger]) => (
                <Pressable key={label} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 18, paddingHorizontal: 22, paddingVertical: 13 }}>
                  <Ionicons name={icon} size={22} color={danger ? C.danger : '#6B7280'} />
                  <Text style={{ fontSize: 16, color: danger ? C.danger : C.text }}>{label}</Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
          {mode === 'edit' && (
            <View style={{ padding: 16, gap: 12 }}>
              <Text style={s.title}>Edit message</Text>
              <TextInput value={text} onChangeText={setText} multiline autoFocus style={{ borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 10, maxHeight: 160, color: C.text }} />
              <Pressable disabled={!text.trim()} onPress={() => run(() => patch(`/api/messages/${m.id}`, { body: text }))} style={{ alignSelf: 'flex-end', padding: 6 }}>
                <Text style={{ color: C.brand, fontWeight: '700' }}>Save</Text>
              </Pressable>
            </View>
          )}
          {mode === 'forward' && (
            <ScrollView>
              <Text style={[s.title, { padding: 16 }]}>Forward to</Text>
              {chats.map((c) => (
                <Pressable key={c.id} style={s.listRow} onPress={() => run(() => post(`/api/conversations/${c.id}/messages`, { body: plain }), 'Message forwarded.')}>
                  <Text style={s.title}>{c.title}</Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  )
}

export function MessageRow({ m, navigation, bubble, onReply, seen }) {
  const { user } = useApp()
  const mine = m.sender && m.sender.id === user.id
  const meetingIds = [...(m.body || '').matchAll(/\[meeting:(\d+)\]/g)].map((x) => x[1])
  const [menu, setMenu] = useState(false)
  const react = (e) => post(`/api/messages/${m.id}/react`, { emoji: e }).catch(() => {})
  const actions = () => setMenu(true)
  const gone = useHidden(m.id)
  if (gone) return null
  if (m.kind === 'system') {
    return (
      <View style={{ alignItems: 'center', marginVertical: 6, paddingHorizontal: 12 }}>
        <Text style={[s.sub, { textAlign: 'center' }]}>{(m.body || '').replace(/\n?\[meeting:\d+\]/g, '')}</Text>
        {meetingIds.map((id) => <MeetingCard key={id} id={id} navigation={navigation} />)}
      </View>
    )
  }
  const right = bubble && mine
  return (
    <Pressable onLongPress={actions} delayLongPress={300}
      style={{ flexDirection: right ? 'row-reverse' : 'row', gap: 8, paddingHorizontal: 12, paddingVertical: 5, alignSelf: right ? 'flex-end' : 'stretch', maxWidth: bubble ? '88%' : '100%' }}>
      {!right && <Avatar user={m.sender} size={30} />}
      <View style={{ flexShrink: 1, alignItems: right ? 'flex-end' : 'flex-start' }}>
        {!right && <Text style={{ fontWeight: '600', fontSize: 13, color: C.text, marginBottom: 2 }}>{m.sender.name}</Text>}
        <View style={bubble ? { backgroundColor: right ? C.brandSoft : C.surface, borderRadius: 12, paddingHorizontal: 11, paddingVertical: 7 } : null}>
          {m.subject ? <Text style={{ fontWeight: '700', fontSize: 16, marginBottom: 3, color: C.text }}>{m.subject}</Text> : null}
          {m.deleted ? <Text style={[s.sub, { fontStyle: 'italic' }]}>This message has been deleted.</Text> : <MessageText text={m.body} />}
          {m.kind === 'call' && meetingIds.map((id) => <MeetingCard key={id} id={id} navigation={navigation} />)}
          {(m.files || []).map((f) => (
            <Pressable key={f.id} onPress={() => Linking.openURL(fileUrl(f.id))} style={{ marginTop: 6, borderWidth: 1, borderColor: C.line, borderRadius: 8, padding: 8, backgroundColor: '#fff' }}>
              <Text style={{ color: C.brand, fontWeight: '600' }}>📎 {f.filename}</Text>
            </Pressable>
          ))}
        </View>
        {/* Time and ticks sit under the message. Two ticks and "Seen" mean it has been read. */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 }}>
          {m.important && <Text style={{ fontSize: 11, color: C.danger, fontWeight: '700' }}>IMPORTANT</Text>}
          {m.pinned && !m.deleted && <Ionicons name="pin" size={12} color="#6B7280" />}
          <Text style={{ fontSize: 11, color: C.text3 }}>{new Date(m.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}{m.edited ? ' · Edited' : ''}</Text>
          {bubble && mine && !m.deleted ? <Ionicons name={seen || m.delivered_by?.length ? 'checkmark-done' : 'checkmark'} size={16} color="#9CA3AF" /> : null}
          {bubble && mine && !m.deleted && seen ? <Text style={{ fontSize: 11, color: C.text3 }}>Seen</Text> : null}
        </View>
        {m.reactions && m.reactions.length > 0 && (
          <View style={[s.row, { gap: 4, marginTop: 4 }]}>
            {m.reactions.map((r) => (
              <Pressable key={r.emoji} onPress={() => react(r.emoji)} style={{ borderWidth: 1, borderColor: r.user_ids.includes(user.id) ? C.brand : C.line, backgroundColor: r.user_ids.includes(user.id) ? C.brandSoft : '#fff', borderRadius: 12, paddingHorizontal: 7, paddingVertical: 1 }}>
                <Text>{r.emoji} {r.count}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>
      {menu && <MessageActions m={m} mine={mine} isAdmin={user.role === 'admin'} onReply={onReply} onClose={() => setMenu(false)} />}
    </Pressable>
  )
}

export function Composer({ target, parentId, onSent, placeholder = 'Type a message', members }) {
  const { emit, people } = useApp()
  const [text, setText] = useState('')
  const [files, setFiles] = useState([])
  const [busy, setBusy] = useState(false)
  const last = useRef(0)
  const mentionIds = () => {
    const pool = members ? members.map((id) => people[id]).filter(Boolean) : Object.values(people)
    const ids = pool.filter((p) => text.includes('@' + p.name)).map((p) => p.id)
    if (text.includes('@Everyone')) ids.push('all')
    return ids
  }
  const [menu, setMenu] = useState(null) // null | 'main' | 'emoji'
  const [important, setImportant] = useState(false)
  const pickPhoto = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 0.8 })
    if (!r.canceled) for (const a of r.assets) { try { setFiles((x) => [...x, null]); const up = await upload(a, target); setFiles((x) => [...x.filter(Boolean), up]) } catch (e) { Alert.alert(e.message); setFiles((x) => x.filter(Boolean)) } }
  }
  const takePhoto = async () => {
    const p = await ImagePicker.requestCameraPermissionsAsync(); if (!p.granted) return
    const r = await ImagePicker.launchCameraAsync({ quality: 0.8 })
    if (!r.canceled) { try { const up = await upload(r.assets[0], target); setFiles((x) => [...x, up]) } catch (e) { Alert.alert(e.message) } }
  }
  const pickDoc = async () => {
    const r = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true })
    if (!r.canceled) for (const a of r.assets) { try { const up = await upload(a, target); setFiles((x) => [...x, up]) } catch (e) { Alert.alert(e.message) } }
  }
  const attach = () => setMenu('main')
  const later = (fn) => { setMenu(null); setTimeout(fn, 350) }
  const menuItems = [
    ['📷', 'Photo or video', () => later(pickPhoto)],
    ['📸', 'Take a photo', () => later(takePhoto)],
    ['📄', 'Document', () => later(pickDoc)],
    ['😊', 'Emoji', () => setMenu('emoji')],
    ['@', 'Mention someone', () => { setMenu(null); setText((x) => x + (x && !x.endsWith(' ') ? ' @' : '@')) }],
    ['❗', important ? 'Remove important mark' : 'Mark as important', () => { setMenu(null); setImportant((x) => !x) }],
  ]
  const send = async () => {
    const ready = files.filter(Boolean)
    if (busy || (!text.trim() && !ready.length)) return
    setBusy(true)
    const path = target.channel_id ? `/api/channels/${target.channel_id}/messages` : `/api/conversations/${target.conversation_id}/messages`
    try {
      const m = await post(path, { body: text, parent_id: parentId, file_ids: ready.map((f) => f.id), mention_ids: mentionIds(), important })
      setText(''); setFiles([]); setImportant(false); onSent && onSent(m)
    } catch (e) { Alert.alert('Not sent', e.message) } finally { setBusy(false) }
  }
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: C.line, backgroundColor: C.surface, paddingHorizontal: 8, paddingVertical: 6 }}>
      {important && <Text style={{ color: C.danger, fontWeight: '700', fontSize: 12, marginBottom: 4, marginLeft: 6 }} onPress={() => setImportant(false)}>❗ Marked as important · tap to remove</Text>}
      {files.length > 0 && <Text style={[s.sub, { marginBottom: 4, marginLeft: 6 }]}>{files.map((f) => (f ? '📎 ' + f.filename : 'Uploading…')).join('   ')}</Text>}
      <View style={[s.row, { gap: 6 }]}>
        <Pressable onPress={attach} style={{ padding: 8 }}><Text style={{ fontSize: 22, color: C.text2 }}>＋</Text></Pressable>
        <TextInput value={text} onChangeText={(t) => { setText(t); const n = Date.now(); if (n - last.current > 2500) { last.current = n; emit('typing', { ...target, parent_id: parentId }) } }}
          placeholder={placeholder} placeholderTextColor={C.text3} multiline
          style={{ flex: 1, maxHeight: 120, fontSize: 15, color: C.text, backgroundColor: C.bg, borderRadius: 18, paddingHorizontal: 14, paddingTop: 9, paddingBottom: 9 }} />
        <Pressable onPress={send} disabled={busy} style={{ backgroundColor: text.trim() || files.length ? C.brand : '#C7C9F5', width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#fff', fontSize: 18, fontWeight: '700' }}>➤</Text>
        </Pressable>
      </View>
      <Modal transparent animationType="slide" visible={!!menu} onRequestClose={() => setMenu(null)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,.35)', justifyContent: 'flex-end' }} onPress={() => setMenu(null)}>
          <Pressable onPress={() => {}} style={{ backgroundColor: '#fff', borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 8, paddingBottom: 28 }}>
            {menu === 'emoji' ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', padding: 6 }}>
                {EMOJI.map((e) => (
                  <Pressable key={e} onPress={() => { setText((x) => x + e); setMenu(null) }} style={{ width: '12.5%', alignItems: 'center', paddingVertical: 8 }}>
                    <Text style={{ fontSize: 26 }}>{e}</Text>
                  </Pressable>
                ))}
              </View>
            ) : menuItems.map(([icon, label, onPress]) => (
              <Pressable key={label} onPress={onPress} style={[s.listRow, { gap: 16 }]}>
                <Text style={{ fontSize: 22, width: 30, textAlign: 'center' }}>{icon}</Text>
                <Text style={[s.title, { fontWeight: '500' }]}>{label}</Text>
              </Pressable>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  )
}

// Keeps the message box just above the keyboard. It adds only as much space as the keyboard
// still covers, and checks again whenever the screen resizes, so there is never a double gap.
export function Screen({ children }) {
  const ref = useRef(null)
  const keyboardTop = useRef(null)
  const [covered, setCovered] = useState(0)
  const measure = () => {
    if (keyboardTop.current === null) return
    ref.current?.measureInWindow((x, y, w, h) => {
      // Android measures from below the status bar, but gives the keyboard position from the top of the screen.
      const statusBar = Platform.OS === 'android' ? StatusBar.currentHeight || 0 : 0
      if (keyboardTop.current !== null) setCovered(Math.max(0, y + h + statusBar - keyboardTop.current))
    })
  }
  useEffect(() => {
    let timer
    const show = Keyboard.addListener('keyboardDidShow', (e) => {
      keyboardTop.current = e.endCoordinates.screenY
      clearTimeout(timer)
      timer = setTimeout(measure, 150) // wait for the phone to finish moving the screen
    })
    const hide = Keyboard.addListener('keyboardDidHide', () => { clearTimeout(timer); keyboardTop.current = null; setCovered(0) })
    return () => { clearTimeout(timer); show.remove(); hide.remove() }
  }, [])
  return <View ref={ref} collapsable={false} onLayout={measure} style={{ flex: 1, backgroundColor: C.bg, paddingBottom: covered }}>{children}</View>
}

export { ScrollView, patch }