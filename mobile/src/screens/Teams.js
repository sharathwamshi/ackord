import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Alert, DeviceEventEmitter, FlatList, Modal, Pressable, ScrollView, SectionList, Switch, Text, View } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { api, get, patch, post } from '../api'
import { useApp } from '../store'
import { usePull } from '../pull'
import { Avatar, Button, C, Empty, Input, Loading, s } from '../ui'
import { Composer, MessageRow, Screen } from '../messages'

// Bottom sheet with a list of choices: [label, onPress, isDanger].
function Sheet({ visible, items, onClose }) {
  const insets = useSafeAreaInsets()
  return (
    <Modal transparent animationType="fade" visible={visible} onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,.35)', justifyContent: 'flex-end' }} onPress={onClose}>
        <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingBottom: Math.max(insets.bottom, 48) + 16 }}>
          {items.map(([label, onPress, danger]) => (
            <Pressable key={label} style={s.listRow} onPress={() => { onClose(); onPress() }}>
              <Text style={[s.title, { fontWeight: '500' }, danger && { color: C.danger }]}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </Pressable>
    </Modal>
  )
}

function Panel({ title, onClose, children }) {
  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <View style={[s.row, { padding: 16, paddingTop: 40, backgroundColor: '#fff', alignItems: 'center' }]}>
          <Text style={{ flex: 1, fontSize: 18, fontWeight: '700', color: C.text }}>{title}</Text>
          <Pressable onPress={onClose} hitSlop={12}><Text style={{ fontSize: 20, color: C.text2 }}>✕</Text></Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 8 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
      </View>
    </Modal>
  )
}

function AddChannel({ team, onClose, onDone }) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [isPrivate, setPrivate] = useState(false)
  const create = async () => {
    try { await post(`/api/teams/${team.id}/channels`, { name, description, is_private: isPrivate }); onDone(); onClose() } catch (e) { Alert.alert(e.message) }
  }
  return (
    <Panel title={`Add channel to ${team.name}`} onClose={onClose}>
      <Text style={s.label}>Channel name</Text>
      <Input value={name} onChangeText={setName} />
      <Text style={s.label}>Description</Text>
      <Input value={description} onChangeText={setDescription} />
      <View style={[s.row, { alignItems: 'center' }]}><Text style={[s.title, { flex: 1 }]}>Private channel</Text><Switch value={isPrivate} onValueChange={setPrivate} /></View>
      <Button title="Create channel" onPress={create} disabled={!name.trim()} style={{ marginTop: 10 }} />
    </Panel>
  )
}

function ManageTeam({ id, onClose, onDone, onDelete }) {
  const { user, people } = useApp()
  const [t, setT] = useState(null)
  const [tab, setTab] = useState('members')
  const [sel, setSel] = useState([])
  const [form, setForm] = useState({ name: '', description: '', visibility: 'private' })
  const load = useCallback(() => get(`/api/teams/${id}`).then((d) => {
    setT(d); setForm({ name: d.name, description: d.description || '', visibility: d.visibility })
  }).catch((e) => { Alert.alert(e.message); onClose() }), [id])
  useEffect(() => { load() }, [load])
  const act = async (promise) => { try { await promise; await load(); onDone(); return true } catch (e) { Alert.alert(e.message); return false } }
  if (!t) return <Panel title="Manage team" onClose={onClose}><Loading /></Panel>
  const owner = t.my_role === 'owner' || user.role === 'admin'
  const others = Object.values(people).filter((p) => !t.members.some((m) => m.id === p.id))
  const memberMenu = (m) => Alert.alert(m.name, [m.title, m.email, m.phone].filter(Boolean).join('\n'), owner && m.id !== user.id ? [
    { text: m.team_role === 'owner' ? 'Make member' : 'Make owner', onPress: () => act(patch(`/api/teams/${id}/members/${m.id}`, { role: m.team_role === 'owner' ? 'member' : 'owner' })) },
    { text: 'Remove from team', style: 'destructive', onPress: () => act(api(`/api/teams/${id}/members/${m.id}`, { method: 'DELETE' })) },
    { text: 'Close', style: 'cancel' },
  ] : [{ text: 'Close' }], { cancelable: true })
  const archive = () => Alert.alert('Archive this team?', 'Members will no longer see it.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Archive', style: 'destructive', onPress: async () => { if (await act(patch(`/api/teams/${id}`, { archived: true }))) onClose() } },
  ])
  return (
    <Panel title={`Manage ${t.name}`} onClose={onClose}>
      {owner && (
        <View style={[s.row, { gap: 8 }]}>
          {[['members', 'Members'], ['add', 'Add members'], ['settings', 'Settings']].map(([k, l]) => <Button key={k} small title={l} kind={tab === k ? 'primary' : 'plain'} onPress={() => setTab(k)} style={{ flex: 1 }} />)}
        </View>
      )}
      {tab === 'members' && t.members.map((m) => (
        <Pressable key={m.id} style={s.listRow} onPress={() => memberMenu(m)}>
          <Avatar user={m} size={36} />
          <View style={{ flex: 1 }}><Text style={s.title}>{m.name}</Text><Text style={s.sub}>{m.team_role === 'owner' ? 'Owner' : 'Member'}</Text></View>
          <Text style={{ fontSize: 20, color: C.text2 }}>⋮</Text>
        </Pressable>
      ))}
      {tab === 'add' && (
        <>
          {others.length === 0 && <Text style={s.sub}>Everyone is already in this team.</Text>}
          {others.map((p) => (
            <Pressable key={p.id} style={s.listRow} onPress={() => setSel(sel.includes(p.id) ? sel.filter((x) => x !== p.id) : [...sel, p.id])}>
              <Avatar user={p} size={36} />
              <View style={{ flex: 1 }}><Text style={s.title}>{p.name}</Text><Text style={s.sub}>{p.email}</Text></View>
              <Text style={{ fontSize: 20, color: C.brand }}>{sel.includes(p.id) ? '☑' : '☐'}</Text>
            </Pressable>
          ))}
          <Button title={`Add ${sel.length || ''} to team`} disabled={!sel.length} onPress={async () => { if (await act(post(`/api/teams/${id}/members`, { user_ids: sel }))) { setSel([]); setTab('members') } }} />
        </>
      )}
      {tab === 'settings' && (
        <>
          <Text style={s.label}>Team name</Text>
          <Input value={form.name} onChangeText={(name) => setForm({ ...form, name })} />
          <Text style={s.label}>Description</Text>
          <Input value={form.description} onChangeText={(description) => setForm({ ...form, description })} />
          <View style={[s.row, { alignItems: 'center' }]}><Text style={[s.title, { flex: 1 }]}>Private team</Text><Switch value={form.visibility === 'private'} onValueChange={(v) => setForm({ ...form, visibility: v ? 'private' : 'public' })} /></View>
          <Button title="Save changes" onPress={async () => { if (await act(patch(`/api/teams/${id}`, form))) Alert.alert('Team updated.') }} style={{ marginTop: 10 }} />
          <Button kind="plain" title="Archive team" onPress={archive} />
          <Button kind="plain" title="Delete team" onPress={() => onDelete(t, onClose)} />
        </>
      )}
    </Panel>
  )
}

export function TeamsList({ navigation }) {
  const { on, refreshAll, user } = useApp()
  const [menuFor, setMenuFor] = useState(null)
  const [channelFor, setChannelFor] = useState(null)
  const [manageId, setManageId] = useState(null)
  const [teams, setTeams] = useState(null)
  const load = useCallback(() => get('/api/teams').then(setTeams).catch(() => setTeams((l) => l || [])), [])
  const pull = usePull(async () => { await load(); await refreshAll() })
  useEffect(() => { const sub = DeviceEventEmitter.addListener('app:refresh', load); return () => sub.remove() }, [load])
  useFocusEffect(useCallback(() => { load() }, [load]))
  useEffect(() => {
    const offs = [on('teams:changed', load), on('message:new', (m) => m.channel_id && load())]
    return () => offs.forEach((f) => f())
  }, [on, load])
  const confirm = (title, message, label, run) => Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: label, style: 'destructive', onPress: async () => { try { await run(); load() } catch (e) { Alert.alert(e.message) } } },
  ])
  const leave = (team) => confirm(`Leave ${team.name}?`, undefined, 'Leave', () => post(`/api/teams/${team.id}/leave`))
  const remove = (team, after) => confirm(`Delete ${team.name}?`, 'This permanently removes the team, its channels and their messages.', 'Delete',
    async () => { await api(`/api/teams/${team.id}`, { method: 'DELETE' }); if (after) after() })
  const items = menuFor ? [
    ['Add channel', () => setChannelFor(menuFor)],
    ['Manage team', () => setManageId(menuFor.id)],
    ['Leave team', () => leave(menuFor), true],
    ['Delete team', () => remove(menuFor), true], // the server allows only owners and admins
  ] : []
  if (teams === null) return <Loading />
  if (!teams.length) return <Empty title="No teams yet" text="Ask your admin to add you to a team, or join one from the web app." />
  return (
    <View style={{ flex: 1 }}>
    <SectionList style={{ backgroundColor: C.bg }} sections={teams.map((t) => ({ team: t, data: t.channels || [] }))}
      keyExtractor={(c) => String(c.id)} refreshControl={pull}
      renderSectionHeader={({ section: { team } }) => (
        <View style={[s.row, { gap: 10, paddingHorizontal: 16, paddingTop: 18, paddingBottom: 8 }]}>
          <View style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: team.color, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>{team.name.slice(0, 2).toUpperCase()}</Text>
          </View>
          <Text style={[s.title, { flex: 1, fontSize: 16 }]} numberOfLines={1}>{team.name}</Text>
          <Pressable onPress={() => setMenuFor(team)} hitSlop={12} accessibilityLabel={`Options for ${team.name}`} style={{ paddingHorizontal: 8 }}>
            <Text style={{ fontSize: 22, fontWeight: '700', color: C.text2 }}>⋮</Text>
          </Pressable>
        </View>
      )}
      renderItem={({ item: c, section: { team } }) => (
        <Pressable style={s.listRow} onPress={() => navigation.navigate('Channel', { id: c.id, title: c.name, team: team.name })}>
          <Text style={{ color: C.text3, fontSize: 16 }}>{c.is_private ? '🔒' : '#'}</Text>
          <Text style={[s.title, { flex: 1, fontWeight: c.unread && !c.muted ? '800' : '500' }]}>{c.name}</Text>
          {c.unread > 0 && !c.muted && <View style={s.badge}><Text style={s.badgeText}>{c.unread}</Text></View>}
        </Pressable>
      )} />
      <Sheet visible={!!menuFor} items={items} onClose={() => setMenuFor(null)} />
      {channelFor && <AddChannel team={channelFor} onClose={() => setChannelFor(null)} onDone={load} />}
      {manageId && <ManageTeam id={manageId} onClose={() => { setManageId(null); load() }} onDone={load} onDelete={remove} />}
    </View>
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