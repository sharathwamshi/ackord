import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { ActivityIndicator, Alert, Animated, AppState, DeviceEventEmitter, FlatList, Modal, PanResponder, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { get, patch, post } from '../api'
import { useApp } from '../store'
import { usePull } from '../pull'
import { Avatar, Button, C, Empty, Loading, s, timeShort } from '../ui'
import { Composer, DayLabel, MessageRow, Screen } from '../messages'

// Drag a row to the left to delete it. A short drag springs back.
function SwipeRow({ onDelete, children }) {
  const { width } = useWindowDimensions()
  const x = useRef(new Animated.Value(0)).current
  const latest = useRef({})
  latest.current = { onDelete, width }
  const back = () => Animated.spring(x, { toValue: 0, useNativeDriver: true }).start()
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => g.dx < -10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
    onPanResponderMove: (_, g) => x.setValue(Math.min(0, g.dx)),
    onPanResponderTerminationRequest: () => false,
    onPanResponderRelease: (_, g) => {
      const { width: w, onDelete: remove } = latest.current
      if (g.dx > -w * 0.35) { back(); return }
      Animated.timing(x, { toValue: -w, duration: 180, useNativeDriver: true }).start(() => remove(back))
    },
    onPanResponderTerminate: back,
  })).current
  return (
    <View style={{ backgroundColor: C.danger }}>
      <View style={{ position: 'absolute', top: 0, bottom: 0, right: 20, justifyContent: 'center' }}>
        <Text style={{ color: '#fff', fontWeight: '700' }}>🗑 Delete</Text>
      </View>
      <Animated.View style={{ backgroundColor: '#fff', transform: [{ translateX: x }] }} {...pan.panHandlers}>
        {children}
      </Animated.View>
    </View>
  )
}

export function ChatList({ navigation }) {
  const { on, user, refreshAll } = useApp()
  const [list, setList] = useState(null)
  const [q, setQ] = useState('')
  const load = useCallback(() => get('/api/conversations').then(setList).catch(() => setList((l) => l || [])), [])
  const pull = usePull(async () => { await load(); await refreshAll() })
  useEffect(() => { const sub = DeviceEventEmitter.addListener('app:refresh', load); return () => sub.remove() }, [load])
  useFocusEffect(useCallback(() => { load() }, [load]))
  useEffect(() => {
    const offs = [on('message:new', (m) => m.conversation_id && load()), on('conversations:changed', load), on('read', load)]
    return () => offs.forEach((f) => f())
  }, [on, load])
  // Empty the search box when you leave the Chat tab.
  useEffect(() => navigation.getParent()?.addListener('blur', () => setQ('')), [navigation])
  useLayoutEffect(() => {
    navigation.setOptions({ headerRight: () => <Pressable onPress={() => navigation.navigate('NewChat')} style={{ paddingHorizontal: 8 }}><Text style={{ color: C.brand, fontSize: 15, fontWeight: '600' }}>New chat</Text></Pressable> })
  }, [navigation])
  // Removes the chat from your list only. It comes back if a new message arrives.
  const deleteChat = (c, reset) => {
    Alert.alert('Delete chat?', `"${c.title}" will be removed from your chat list.`, [
      { text: 'Cancel', style: 'cancel', onPress: reset },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await patch(`/api/conversations/${c.id}`, { hidden: true })
            setList((l) => l.filter((x) => x.id !== c.id))
          } catch (e) { reset(); Alert.alert('Not deleted', e.message) }
        },
      },
    ], { cancelable: false })
  }
  if (list === null) return <Loading />
  const shown = list.filter((c) => !q || c.title.toLowerCase().includes(q.toLowerCase()))
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <TextInput value={q} onChangeText={setQ} placeholder="Search chats" placeholderTextColor={C.text3}
        style={{ margin: 12, backgroundColor: '#ECEEF4', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15 }} />
      <FlatList data={shown} keyExtractor={(c) => String(c.id)} refreshControl={pull}
        ListEmptyComponent={<Empty title="No chats yet" text="Start a chat with anyone in your organisation."><Button title="New chat" onPress={() => navigation.navigate('NewChat')} /></Empty>}
        renderItem={({ item: c }) => {
          const other = c.members.find((m) => m.id !== user.id) || c.members[0]
          return (
            <SwipeRow onDelete={(reset) => deleteChat(c, reset)}>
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
            </SwipeRow>
          )
        }} />
    </View>
  )
}

export function NewChat({ navigation }) {
  const { people, user, refreshAll } = useApp()
  const pull = usePull(refreshAll)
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
      <FlatList data={list} keyExtractor={(p) => String(p.id)} refreshControl={pull} renderItem={({ item: p }) => (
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

// The three-dot menu in a chat header, with the same options as the web app.
function ChatMenu({ visible, conv, onClose, onChange, onLeft }) {
  const insets = useSafeAreaInsets()
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState('')
  if (!conv) return null
  const close = () => { setRenaming(false); onClose() }
  const update = async (body, after) => {
    close()
    try { onChange(await patch(`/api/conversations/${conv.id}`, body)); if (after) after() } catch (e) { Alert.alert(e.message) }
  }
  const leave = () => {
    close()
    Alert.alert('Leave this chat?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: async () => { try { await post(`/api/conversations/${conv.id}/leave`); onLeft() } catch (e) { Alert.alert(e.message) } } },
    ])
  }
  const items = [
    [conv.pinned ? 'Unpin chat' : 'Pin chat', () => update({ pinned: !conv.pinned })],
    [conv.muted ? 'Unmute' : 'Mute', () => update({ muted: !conv.muted })],
    ...(conv.kind === 'group' ? [['Rename group', () => { setName(conv.custom_title || ''); setRenaming(true) }]] : []),
    ['Hide chat', () => update({ hidden: true }, onLeft)],
    ...(conv.kind !== 'dm' ? [['Leave', leave, true]] : []),
  ]
  return (
    <Modal transparent animationType="fade" visible={visible} onRequestClose={close}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,.35)', justifyContent: renaming ? 'center' : 'flex-end' }} onPress={close}>
        <Pressable onPress={() => {}} style={{ backgroundColor: '#fff', borderRadius: 16, paddingVertical: 8, paddingBottom: renaming ? 12 : Math.max(insets.bottom, 48) + 16, marginHorizontal: renaming ? 20 : 0 }}>
          {renaming ? (
            <View style={{ padding: 16, gap: 12 }}>
              <Text style={s.title}>Group name</Text>
              <TextInput value={name} onChangeText={setName} autoFocus style={{ borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 10, color: C.text }} />
              <Pressable onPress={() => update({ title: name })} style={{ alignSelf: 'flex-end', padding: 6 }}><Text style={{ color: C.brand, fontWeight: '700' }}>Save</Text></Pressable>
            </View>
          ) : items.map(([label, onPress, danger]) => (
            <Pressable key={label} style={s.listRow} onPress={onPress}><Text style={[s.title, { fontWeight: '500' }, danger && { color: C.danger }]}>{label}</Text></Pressable>
          ))}
        </Pressable>
      </Pressable>
    </Modal>
  )
}

export function Conversation({ route, navigation }) {
  const { id } = route.params
  const { on, markRead, people, user, refreshAll } = useApp()
  const [msgs, setMsgs] = useState(null)
  const [conv, setConv] = useState(null)
  const [typing, setTyping] = useState('')
  const [menu, setMenu] = useState(false)
  const listRef = useRef(null)

  // Mark as read only when this chat is really on screen.
  const seeNow = useCallback(() => {
    if (AppState.currentState === 'active' && navigation.isFocused()) markRead({ conversation_id: id })
  }, [id, markRead, navigation])

  const reload = useCallback(() => {
    seeNow()
    return Promise.all([
      get(`/api/conversations/${id}`).then(setConv).catch(() => {}),
      get(`/api/conversations/${id}/messages`).then((d) => {
        setMsgs(d.messages)
        d.messages.forEach((m) => {
          if (m.sender?.id !== user.id && !m.delivered_by?.some((person) => person.id === user.id)) {
            post(`/api/messages/${m.id}/delivered`).catch(() => {})
          }
        })
      }).catch(() => setMsgs((l) => l || [])),
    ])
  }, [id, seeNow, user.id])
  const nearBottom = useRef(true)
  const pull = usePull(async () => { await reload(); await refreshAll() })
  const [spin, setSpin] = useState(false)
  const tapRefresh = useCallback(async () => { setSpin(true); try { await reload() } catch (e) { /* ignore */ } setTimeout(() => setSpin(false), 700) }, [reload])
  useEffect(() => { reload() }, [reload])
  // Reload when you come back to this screen or reopen the app.
  useEffect(() => {
    const offFocus = navigation.addListener('focus', reload)
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active' && navigation.isFocused()) reload() })
    return () => { offFocus(); sub.remove() }
  }, [navigation, reload])
  useEffect(() => {
    const up = (m) => {
      if (m.conversation_id !== id) return
      setMsgs((l) => (l ? (l.some((x) => x.id === m.id) ? l.map((x) => (x.id === m.id ? m : x)) : [...l, m]) : l))
      if (m.sender && m.sender.id !== user.id) seeNow()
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
  }, [on, id, seeNow, user.id])
  useLayoutEffect(() => {
    const other = conv && conv.members.find((m) => m.id !== user.id)
    const live = other && people[other.id]
    navigation.setOptions({
      title: (conv && conv.title) || route.params.title || 'Chat',
      headerRight: () => (
        <View style={[s.row, { gap: 14, alignItems: 'center' }]}>
          <Pressable onPress={tapRefresh} hitSlop={10} style={{ width: 24, alignItems: 'center' }}>{spin ? <ActivityIndicator size="small" color={C.brand} /> : <Text style={{ fontSize: 20 }}>🔄</Text>}</Pressable>
          <Pressable onPress={() => startCall(navigation, { conversation_id: id, video: false })}><Text style={{ fontSize: 20 }}>📞</Text></Pressable>
          <Pressable onPress={() => startCall(navigation, { conversation_id: id, video: true })}><Text style={{ fontSize: 20 }}>📹</Text></Pressable>
          <Pressable onPress={() => setMenu(true)} hitSlop={10} accessibilityLabel="More options" style={{ paddingHorizontal: 4 }}><Text style={{ fontSize: 22, fontWeight: '700', color: C.text2 }}>⋮</Text></Pressable>
        </View>
      ),
      headerTitle: () => (
        <View><Text style={[s.title, { fontSize: 16 }]} numberOfLines={1}>{(conv && conv.title) || route.params.title}</Text>
          {live ? <Text style={s.sub}>{live.status_message || (live.presence === 'offline' ? 'Offline' : live.presence === 'available' ? 'Available' : live.presence)}</Text> : null}</View>
      ),
    })
  }, [navigation, conv, people, id, route.params.title, user.id, tapRefresh, spin])

  if (msgs === null) return <Loading />
  const others = conv ? conv.members.filter((m) => m.id !== user.id).map((m) => m.id) : []
  const isSeen = (m) => others.length > 0 && others.every((uid) => (m.read_by || []).some((p) => p.id === uid))
  return (
    <Screen>
      {msgs.length === 0 ? (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }} refreshControl={pull}>
          <Empty title="Say hello 👋" text="This is the beginning of your chat." />
        </ScrollView>
      ) : (
        <FlatList ref={listRef} data={msgs} keyExtractor={(m) => String(m.id)}
          renderItem={({ item, index }) => (
            <View>
              {(index === 0 || new Date(msgs[index - 1].created_at).toDateString() !== new Date(item.created_at).toDateString()) && <DayLabel at={item.created_at} />}
              <MessageRow m={item} navigation={navigation} bubble seen={isSeen(item)} />
            </View>
          )}
          extraData={conv}
          refreshControl={pull}
          scrollEventThrottle={100}
          onScroll={(e) => { const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent; nearBottom.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 80 }}
          onContentSizeChange={() => { if (nearBottom.current && listRef.current) listRef.current.scrollToEnd({ animated: false }) }}
          contentContainerStyle={{ paddingVertical: 8 }} />
      )}
      {typing ? <Text style={[s.sub, { paddingHorizontal: 16, paddingBottom: 4, fontStyle: 'italic' }]}>{typing}</Text> : null}
      <Composer target={{ conversation_id: id }} members={conv ? conv.members.map((m) => m.id) : undefined} />
      <ChatMenu visible={menu} conv={conv} onClose={() => setMenu(false)} onChange={setConv} onLeft={() => navigation.goBack()} />
    </Screen>
  )
}