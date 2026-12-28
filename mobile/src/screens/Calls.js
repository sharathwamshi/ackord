import React, { useState } from 'react'
import { FlatList, Pressable, Text, View } from 'react-native'
import { useApp } from '../store'
import { usePull } from '../pull'
import { Avatar, C, Empty, PRESENCE, s } from '../ui'
import { startCall } from './Chat'

const TABS = [['all', 'All'], ['available', 'Available'], ['away', 'Away'], ['offline', 'Offline']]
// Busy, Do not disturb and Be right back are listed under Away.
const group = (p) => (p.presence === 'available' ? 'available' : !p.presence || p.presence === 'offline' ? 'offline' : 'away')

export function Calls({ navigation }) {
  const { people, user, refreshAll } = useApp()
  const pull = usePull(refreshAll)
  const [tab, setTab] = useState('all')
  const everyone = Object.values(people).filter((p) => p.id !== user.id)
    .sort((a, b) => (group(a) === 'offline') - (group(b) === 'offline') || a.name.localeCompare(b.name))
  const list = tab === 'all' ? everyone : everyone.filter((p) => group(p) === tab)

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={{ flexDirection: 'row', gap: 6, padding: 10, backgroundColor: '#fff' }}>
        {TABS.map(([key, label]) => {
          const on = tab === key
          const count = key === 'all' ? everyone.length : everyone.filter((p) => group(p) === key).length
          return (
            <Pressable key={key} onPress={() => setTab(key)} style={{ flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 18, backgroundColor: on ? C.brand : C.bg }}>
              <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '600', color: on ? '#fff' : C.text2 }}>{label} {count}</Text>
            </Pressable>
          )
        })}
      </View>
      <FlatList data={list} keyExtractor={(p) => String(p.id)} refreshControl={pull}
        ListEmptyComponent={<Empty title="Nobody here" text="No one has this status right now." />}
        renderItem={({ item: p }) => (
          <View style={s.listRow}>
            <Avatar user={p} size={40} presence={p.presence} />
            <View style={{ flex: 1 }}><Text style={s.title}>{p.name}</Text><Text style={s.sub}>{PRESENCE[p.presence] ? PRESENCE[p.presence][0] : ''}</Text></View>
            <Pressable onPress={() => startCall(navigation, { user_ids: [p.id], video: false })} style={{ padding: 8 }}><Text style={{ fontSize: 20 }}>📞</Text></Pressable>
            <Pressable onPress={() => startCall(navigation, { user_ids: [p.id], video: true })} style={{ padding: 8 }}><Text style={{ fontSize: 20 }}>📹</Text></Pressable>
          </View>
        )} />
    </View>
  )
}