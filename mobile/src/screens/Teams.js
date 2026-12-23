import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Alert, DeviceEventEmitter, FlatList, Pressable, SectionList, Text, View } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { get, post } from '../api'
import { useApp } from '../store'
import { usePull } from '../pull'
import { C, Empty, Loading, s } from '../ui'
import { Composer, MessageRow, Screen } from '../messages'

export function TeamsList({ navigation }) {
  const { on, refreshAll } = useApp()
  const [teams, setTeams] = useState(null)
  const load = useCallback(() => get('/api/teams').then(setTeams).catch(() => setTeams((l) => l || [])), [])
  const pull = usePull(async () => { await load(); await refreshAll() })
  useEffect(() => { const sub = DeviceEventEmitter.addListener('app:refresh', load); return () => sub.remove() }, [load])
  useFocusEffect(useCallback(() => { load() }, [load]))
  useEffect(() => {
    const offs = [on('teams:changed', load), on('message:new', (m) => m.channel_id && load())]
    return () => offs.forEach((f) => f())
  }, [on, load])
  if (teams === null) return <Loading />
  if (!teams.length) return <Empty title="No teams yet" text="Ask your admin to add you to a team, or join one from the web app." />
  return (
    <SectionList style={{ backgroundColor: C.bg }} sections={teams.map((t) => ({ team: t, data: t.channels || [] }))}
      keyExtractor={(c) => String(c.id)} refreshControl={pull}
      renderSectionHeader={({ section: { team } }) => (
        <View style={[s.row, { gap: 10, paddingHorizontal: 16, paddingTop: 18, paddingBottom: 8 }]}>
          <View style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: team.color, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>{team.name.slice(0, 2).toUpperCase()}</Text>
          </View>
          <Text style={[s.title, { fontSize: 16 }]}>{team.name}</Text>
        </View>
      )}
      renderItem={({ item: c, section: { team } }) => (
        <Pressable style={s.listRow} onPress={() => navigation.navigate('Channel', { id: c.id, title: c.name, team: team.name })}>
          <Text style={{ color: C.text3, fontSize: 16 }}>{c.is_private ? '🔒' : '#'}</Text>
          <Text style={[s.title, { flex: 1, fontWeight: c.unread && !c.muted ? '800' : '500' }]}>{c.name}</Text>
          {c.unread > 0 && !c.muted && <View style={s.badge}><Text style={s.badgeText}>{c.unread}</Text></View>}
        </Pressable>
      )} />
  )
}

function Thread({ m, navigation, channelId }) {
  const [open, setOpen] = useState(false)
  const replies = m.replies || []
  if (m.kind === 'system') return <MessageRow m={m} navigation={navigation} />
  return (
    <View style={{ backgroundColor: '#fff', marginHorizontal: 10, marginTop: 10, borderRadius: 12, borderWidth: 1, borderColor: C.line, paddingVertical: 6 }}>
      <MessageRow m={m} navigation={navigation} onReply={() => setOpen(true)} />
      {replies.length > 0 && (
        <View style={{ marginLeft: 26, borderLeftWidth: 2, borderLeftColor: C.line }}>
          {(open ? replies : replies.slice(-2)).map((r) => <MessageRow key={r.id} m={r} navigation={navigation} />)}
        </View>
      )}
      <Pressable onPress={() => setOpen((o) => !o)} style={{ paddingHorizontal: 14, paddingVertical: 6 }}>
        <Text style={{ color: C.brand, fontWeight: '600', fontSize: 13 }}>{open ? 'Hide reply box' : replies.length > 2 ? `See all ${replies.length} replies · Reply` : '↩ Reply'}</Text>
      </Pressable>
      {open && <Composer target={{ channel_id: channelId }} parentId={m.id} placeholder="Reply" />}
    </View>
  )
}

export function Channel({ route, navigation }) {
  const { id } = route.params
  const { on, markRead, refreshAll } = useApp()
  const [msgs, setMsgs] = useState(null)
  const [composer, setComposer] = useState(false)
  const reload = useCallback(() => {
    markRead({ channel_id: id })
    return get(`/api/channels/${id}/messages`).then((d) => setMsgs(d.messages)).catch(() => setMsgs((l) => l || []))
  }, [id, markRead])
  const listRef = useRef(null)
  const nearBottom = useRef(true)
  const pull = usePull(async () => { await reload(); await refreshAll() })
  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle: () => <View><Text style={s.sub}>{route.params.team}</Text><Text style={[s.title, { fontSize: 16 }]}>{route.params.title}</Text></View>,
      headerRight: () => (
        <View style={[s.row, { gap: 14 }]}>
          <Pressable onPress={reload}><Text style={{ fontSize: 20 }}>🔄</Text></Pressable>
          <Pressable onPress={async () => {
            try { const m = await post('/api/meetings/instant', { channel_id: id }); navigation.navigate('Meeting', { id: m.id, video: true }) } catch (e) { Alert.alert(e.message) }
          }} style={{ backgroundColor: C.brand, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 }}><Text style={{ color: '#fff', fontWeight: '600' }}>Meet</Text></Pressable>
        </View>
      ),
    })
  }, [navigation, route.params, id, reload])
  useEffect(() => { reload() }, [reload])
  useEffect(() => {
    const up = (m) => {
      if (m.channel_id !== id) return
      setMsgs((list) => {
        if (!list) return list
        if (m.parent_id) return list.map((p) => (p.id === m.parent_id ? { ...p, replies: [...(p.replies || []).filter((r) => r.id !== m.id), m] } : p))
        return list.some((x) => x.id === m.id) ? list.map((x) => (x.id === m.id ? m : x)) : [...list, m]
      })
      markRead({ channel_id: id })
    }
    const offs = [on('message:new', up), on('message:update', up)]
    return () => offs.forEach((f) => f())
  }, [on, id, markRead])
  if (msgs === null) return <Loading />
  return (
    <Screen>
      {msgs.length === 0 ? (
        <View style={{ flex: 1 }}>
          <Empty title={`Welcome to ${route.params.title}`} text="Start a conversation with your team." />
        </View>
      ) : (
        <FlatList ref={listRef} data={msgs} keyExtractor={(m) => String(m.id)} contentContainerStyle={{ paddingVertical: 10 }}
          renderItem={({ item }) => <Thread m={item} navigation={navigation} channelId={id} />}
          refreshControl={pull}
          scrollEventThrottle={100}
          onScroll={(e) => { const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent; nearBottom.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 80 }}
          onContentSizeChange={() => { if (nearBottom.current && listRef.current) listRef.current.scrollToEnd({ animated: false }) }} />
      )}
      {composer ? <Composer target={{ channel_id: id }} placeholder="Start a new conversation" onSent={() => setComposer(false)} />
        : <View style={{ padding: 10, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: C.line }}>
          <Pressable onPress={() => setComposer(true)} style={{ backgroundColor: C.brand, borderRadius: 10, padding: 12, alignItems: 'center' }}><Text style={{ color: '#fff', fontWeight: '600' }}>New conversation</Text></Pressable>
        </View>}
    </Screen>
  )
}