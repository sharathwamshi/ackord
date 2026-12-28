import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Alert, FlatList, Pressable, RefreshControl, Text, TextInput, View } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { get, post } from '../api'
import { useApp } from '../store'
import { Avatar, Button, C, Empty, Loading, s, timeShort } from '../ui'
import { Composer, MessageRow, Screen } from '../messages'

export function ChatList({ navigation }) {
  const { on, user } = useApp()
  const [list, setList] = useState(null)
  const [q, setQ] = useState('')
  const load = useCallback(() => get('/api/conversations').then(setList).catch(() => setList([])), [])
  useFocusEffect(useCallback(() => { load() }, [load]))
  useEffect(() => {
    const offs = [on('message:new', (m) => m.conversation_id && load()), on('conversations:changed', load), on('read', load)]
    return () => offs.forEach((f) => f())
  }, [on, load])
  useLayoutEffect(() => {
    navigation.setOptions({ headerRight: () => <Pressable onPress={() => navigation.navigate('NewChat')} style={{ paddingHorizontal: 8 }}><Text style={{ color: C.brand, fontSize: 15, fontWeight: '600' }}>New chat</Text></Pressable> })
  }, [navigation])
  if (list === null) return <Loading />
  const shown = list.filter((c) => !q || c.title.toLowerCase().includes(q.toLowerCase()))
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <TextInput value={q} onChangeText={setQ} placeholder="Search chats" placeholderTextColor={C.text3}
        style={{ margin: 12, backgroundColor: '#ECEEF4', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15 }} />
      <FlatList data={shown} keyExtractor={(c) => String(c.id)} refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}
        ListEmptyComponent={<Empty title="No chats yet" text="Start a chat with anyone in your organisation."><Button title="New chat" onPress={() => navigation.navigate('NewChat')} /></Empty>}
        renderItem={({ item: c }) => {
          const other = c.members.find((m) => m.id !== user.id) || c.members[0]
          return (
            <Pressable style={s.listRow} onPress={() => navigation.navigate('Conversation', { id: c.id, title: c.title })}>
              {c.kind === 'dm' ? <Avatar user={other} size={44} presence={other.presence} />
                : <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#E3E6EF', alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 18 }}>👥</Text></View>}
              <View style={{ flex: 1 }}>
                <View style={[s.row, { justifyContent: 'space-between' }]}>
                  <Text style={[s.title, c.unread ? { fontWeight: '800' } : null]} numberOfLines={1}>{c.title}</Text>
                  <Text style={s.sub}>{timeShort(c.last_message_at)}</Text>
                </View>
                <View style={[s.row, { justifyContent: 'space-between', marginTop: 2 }]}>
                  <Text style={[s.sub, { flex: 1 }, c.unread ? { color: C.text, fontWeight: '600' } : null]} numberOfLines={1}>
                    {c.last_message ? `${c.last_message.sender === user.name ? 'You' : c.last_message.sender.split(' ')[0]}: ${c.last_message.body}` : 'No messages yet'}
                  </Text>
                  {c.unread > 0 && <View style={s.badge}><Text style={s.badgeText}>{c.unread}</Text></View>}
                </View>
              </View>
            </Pressable>
          )
        }} />
    </View>
  )
}

export function NewChat({ navigation }) {
  const { people, user } = useApp()
  const [q, setQ] = useState('')
  const [sel, setSel] = useState([])
  const list = Object.values(people).filter((p) => p.id !== user.id && (!q || p.name.toLowerCase().includes(q.toLowerCase())))
  const start = async () => {
    try {
      const c = await post('/api/conversations', { user_ids: sel })
      navigation.replace('Conversation', { id: c.id, title: c.title })
    } catch (e) { Alert.alert(e.message) }
  }
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <TextInput value={q} onChangeText={setQ} placeholder="Type a name" autoFocus placeholderTextColor={C.text3}
        style={{ margin: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 }} />
      <FlatList data={list} keyExtractor={(p) => String(p.id)} renderItem={({ item: p }) => (
        <Pressable style={[s.listRow, sel.includes(p.id) && { backgroundColor: C.brandSoft }]} onPress={() => setSel((x) => (x.includes(p.id) ? x.filter((i) => i !== p.id) : [...x, p.id]))}>
          <Avatar user={p} size={38} presence={p.presence} />
          <View style={{ flex: 1 }}><Text style={s.title}>{p.name}</Text><Text style={s.sub}>{p.title || p.email}</Text></View>
          {sel.includes(p.id) && <Text style={{ color: C.brand, fontSize: 18 }}>✓</Text>}
        </Pressable>
      )} />
      <View style={{ padding: 12, backgroundColor: '#fff' }}><Button title={sel.length > 1 ? `Start group chat (${sel.length})` : 'Start chat'} disabled={!sel.length} onPress={start} /></View>
    </View>
  )
}

export function startCall(navigation, body) {
  return post('/api/calls', body).then((m) => navigation.navigate('Meeting', { id: m.id, video: body.video })).catch((e) => Alert.alert('Call failed', e.message))
}

export function Conversation({ route, navigation }) {
  const { id } = route.params
  const { on, markRead, people, user } = useApp()
  const [msgs, setMsgs] = useState(null)
  const [conv, setConv] = useState(null)
  const [typing, setTyping] = useState('')
  const listRef = useRef(null)

  useEffect(() => {
    get(`/api/conversations/${id}`).then(setConv).catch(() => {})
    get(`/api/conversations/${id}/messages`).then((d) => {
      setMsgs(d.messages)
      d.messages.forEach((m) => {
        if (m.sender?.id !== user.id && !m.delivered_by?.some((person) => person.id === user.id)) {
          post(`/api/messages/${m.id}/delivered`).catch(() => {})
        }
      })
    }).catch(() => setMsgs([]))
    markRead({ conversation_id: id })
  }, [id, markRead, user.id])
  useEffect(() => {
    const up = (m) => {
      if (m.conversation_id !== id) return
      setMsgs((l) => (l ? (l.some((x) => x.id === m.id) ? l.map((x) => (x.id === m.id ? m : x)) : [...l, m]) : l))
      markRead({ conversation_id: id })
    }
    const reloadOnRead = (data) => {
      if (data?.conversation_id === id) {
        get(`/api/conversations/${id}/messages`).then((d) => setMsgs(d.messages)).catch(() => {})
      }
    }
    let t
    const offs = [on('message:new', up), on('message:update', up), on('read', reloadOnRead), on('typing', (d) => {
      if (d.conversation_id !== id) return
      setTyping(`${d.name} is typing…`); clearTimeout(t); t = setTimeout(() => setTyping(''), 3500)
    })]
    return () => offs.forEach((f) => f())
  }, [on, id, markRead])
  useLayoutEffect(() => {
    const other = conv && conv.members.find((m) => m.id !== user.id)
    const live = other && people[other.id]
    navigation.setOptions({
      title: (conv && conv.title) || route.params.title || 'Chat',
      headerRight: () => (
        <View style={[s.row, { gap: 18 }]}>
          <Pressable onPress={() => startCall(navigation, { conversation_id: id, video: false })}><Text style={{ fontSize: 20 }}>📞</Text></Pressable>
          <Pressable onPress={() => startCall(navigation, { conversation_id: id, video: true })}><Text style={{ fontSize: 20 }}>📹</Text></Pressable>
        </View>
      ),
      headerTitle: () => (
        <View><Text style={[s.title, { fontSize: 16 }]} numberOfLines={1}>{(conv && conv.title) || route.params.title}</Text>
          {live ? <Text style={s.sub}>{live.status_message || (live.presence === 'offline' ? 'Offline' : live.presence === 'available' ? 'Available' : live.presence)}</Text> : null}</View>
      ),
    })
  }, [navigation, conv, people, id, route.params.title, user.id])

  if (msgs === null) return <Loading />
  return (
    <Screen>
      <FlatList ref={listRef} data={msgs} keyExtractor={(m) => String(m.id)}
        renderItem={({ item }) => <MessageRow m={item} navigation={navigation} bubble />}
        ListEmptyComponent={<Empty title="Say hello 👋" text="This is the beginning of your chat." />}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
        contentContainerStyle={{ paddingVertical: 8 }} />
      {typing ? <Text style={[s.sub, { paddingHorizontal: 16, paddingBottom: 4, fontStyle: 'italic' }]}>{typing}</Text> : null}
      <Composer target={{ conversation_id: id }} members={conv ? conv.members.map((m) => m.id) : undefined} />
    </Screen>
  )
}
