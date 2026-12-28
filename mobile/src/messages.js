import React, { useEffect, useRef, useState } from 'react'
import { Alert, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native'
import * as DocumentPicker from 'expo-document-picker'
import * as ImagePicker from 'expo-image-picker'
import { api, fileUrl, get, patch, post, upload } from './api'
import { useApp } from './store'
import { Avatar, C, s, timeShort } from './ui'

const QUICK = ['👍', '❤️', '😂', '😮', '😢', '🙏']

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
  useEffect(() => { get(`/api/meetings/${id}`).then(setM).catch(() => {}) }, [id])
  if (!m) return null
  return (
    <View style={[s.row, { backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 10, marginTop: 6, gap: 10 }]}>
      <View style={{ flex: 1 }}><Text style={s.title}>{m.title}</Text><Text style={s.sub}>{m.is_call ? 'Call' : timeShort(m.start_at)}</Text></View>
      <Pressable onPress={() => navigation.navigate('Meeting', { id: m.id })} style={{ backgroundColor: C.brand, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 8 }}>
        <Text style={{ color: '#fff', fontWeight: '600' }}>Join</Text>
      </Pressable>
    </View>
  )
}

export function MessageRow({ m, navigation, bubble, onReply }) {
  const { user } = useApp()
  const mine = m.sender && m.sender.id === user.id
  const meetingIds = [...(m.body || '').matchAll(/\[meeting:(\d+)\]/g)].map((x) => x[1])
  const react = (e) => post(`/api/messages/${m.id}/react`, { emoji: e }).catch(() => {})
  const actions = () => {
    if (m.deleted) return
    const btns = QUICK.slice(0, 3).map((e) => ({ text: `${e} React`, onPress: () => react(e) }))
    if (onReply) btns.push({ text: 'Reply', onPress: onReply })
    btns.push({ text: 'Save', onPress: () => post(`/api/messages/${m.id}/save`) })
    if (mine) btns.push({ text: 'Delete', style: 'destructive', onPress: () => api(`/api/messages/${m.id}`, { method: 'DELETE' }).catch((e) => Alert.alert(e.message)) })
    btns.push({ text: 'Cancel', style: 'cancel' })
    Alert.alert('Message', undefined, btns)
  }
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
        <View style={[s.row, { gap: 6, marginBottom: 2 }]}>
          {!right && <Text style={{ fontWeight: '600', fontSize: 13, color: C.text }}>{m.sender.name}</Text>}
          <Text style={{ fontSize: 11, color: C.text3 }}>{timeShort(m.created_at)}{m.edited ? ' · Edited' : ''}</Text>
          {right ? <Text style={{ color: m.read_by?.length ? C.brand : C.text3, fontSize: 12 }}
            accessibilityLabel={m.read_by?.length ? 'Seen' : m.delivered_by?.length ? 'Delivered' : 'Sent'}>
            {m.read_by?.length || m.delivered_by?.length ? '✓✓' : '✓'}
          </Text> : null}
          {m.important && <Text style={{ fontSize: 11, color: C.danger, fontWeight: '700' }}>IMPORTANT</Text>}
        </View>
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
  const attach = () => Alert.alert('Attach', undefined, [
    { text: 'Photo or video', onPress: async () => {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 0.8 })
      if (!r.canceled) for (const a of r.assets) { try { setFiles((x) => [...x, null]); const up = await upload(a, target); setFiles((x) => [...x.filter(Boolean), up]) } catch (e) { Alert.alert(e.message); setFiles((x) => x.filter(Boolean)) } }
    } },
    { text: 'Take a photo', onPress: async () => {
      const p = await ImagePicker.requestCameraPermissionsAsync(); if (!p.granted) return
      const r = await ImagePicker.launchCameraAsync({ quality: 0.8 })
      if (!r.canceled) { try { const up = await upload(r.assets[0], target); setFiles((x) => [...x, up]) } catch (e) { Alert.alert(e.message) } }
    } },
    { text: 'Document', onPress: async () => {
      const r = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true })
      if (!r.canceled) for (const a of r.assets) { try { const up = await upload(a, target); setFiles((x) => [...x, up]) } catch (e) { Alert.alert(e.message) } }
    } },
    { text: 'Cancel', style: 'cancel' },
  ])
  const send = async () => {
    const ready = files.filter(Boolean)
    if (busy || (!text.trim() && !ready.length)) return
    setBusy(true)
    const path = target.channel_id ? `/api/channels/${target.channel_id}/messages` : `/api/conversations/${target.conversation_id}/messages`
    try {
      const m = await post(path, { body: text, parent_id: parentId, file_ids: ready.map((f) => f.id), mention_ids: mentionIds() })
      setText(''); setFiles([]); onSent && onSent(m)
    } catch (e) { Alert.alert('Not sent', e.message) } finally { setBusy(false) }
  }
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: C.line, backgroundColor: C.surface, paddingHorizontal: 8, paddingVertical: 6 }}>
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
    </View>
  )
}

export function Screen({ children }) {
  return <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>{children}</KeyboardAvoidingView>
}

export { ScrollView, patch }
