import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Alert, Animated, DeviceEventEmitter, FlatList, PanResponder, Pressable, Text, useWindowDimensions, View } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { Ionicons } from '@expo/vector-icons'
import { api, get, post } from '../api'
import { useApp } from '../store'
import { usePull } from '../pull'
import { Avatar, C, Empty, Loading, s, timeShort } from '../ui'
import { openLink } from './Other'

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
      Animated.timing(x, { toValue: -w, duration: 180, useNativeDriver: true }).start(() => remove())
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

export function Activity({ navigation }) {
  const { on, refreshBadges, refreshAll } = useApp()
  const [list, setList] = useState(null)
  const load = useCallback(() => get('/api/notifications').then(setList).catch(() => setList((l) => l || [])), [])
  const pull = usePull(async () => { await load(); await refreshAll() })
  useEffect(() => { const sub = DeviceEventEmitter.addListener('app:refresh', load); return () => sub.remove() }, [load])
  useFocusEffect(useCallback(() => { load() }, [load]))
  useEffect(() => on('notification', load), [on, load])

  const unread = (list || []).filter((n) => !n.read).length
  const count = (list || []).length

  const markAllRead = useCallback(async () => {
    try { await post('/api/notifications/read'); await load(); refreshBadges() } catch (e) { Alert.alert(e.message) }
  }, [load, refreshBadges])

  const clearAll = useCallback(() => {
    Alert.alert('Clear all notifications?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear all',
        style: 'destructive',
        onPress: async () => {
          try { await api('/api/notifications', { method: 'DELETE' }); setList([]); refreshBadges() } catch (e) { Alert.alert(e.message) }
        },
      },
    ])
  }, [refreshBadges])

  const removeOne = async (id) => {
    setList((l) => l.filter((n) => n.id !== id))
    try { await api(`/api/notifications/${id}`, { method: 'DELETE' }); refreshBadges() } catch (e) { Alert.alert('Not deleted', e.message); load() }
  }

  // Clear all, then the bell (tap to mark all as read), at the top right of the screen.
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          {count > 0 && (
            <Pressable onPress={clearAll} style={{ padding: 4 }}>
              <Text style={{ color: C.brand, fontWeight: '600' }}>Clear all</Text>
            </Pressable>
          )}
          <Pressable onPress={markAllRead} disabled={!unread} accessibilityLabel="Mark all as read" style={{ padding: 4 }}>
            <Ionicons name="notifications-outline" size={23} color="#6B7280" />
            {unread > 0 && (
              <View style={{ position: 'absolute', top: -2, right: -6, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: C.danger, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 }}>
                <Text style={{ color: '#fff', fontSize: 9, fontWeight: '700' }}>{unread > 99 ? '99+' : unread}</Text>
              </View>
            )}
          </Pressable>
        </View>
      ),
    })
  }, [navigation, unread, count, markAllRead, clearAll])

  if (list === null) return <Loading />
  return (
    <FlatList style={{ backgroundColor: C.bg }} data={list} keyExtractor={(n) => String(n.id)}
      refreshControl={pull}
      ListEmptyComponent={<Empty title="You're all caught up" text="Mentions, replies, reactions and invitations show up here." />}
      renderItem={({ item: n }) => (
        <SwipeRow onDelete={() => removeOne(n.id)}>
          <Pressable style={[s.listRow, !n.read && { backgroundColor: C.brandSoft }]} onPress={() => { if (!n.read) post('/api/notifications/read', { ids: [n.id] }).then(refreshBadges).catch(() => {}); openLink(navigation, n.link) }}>
            {n.actor ? <Avatar user={n.actor} size={40} /> : (
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#64748B', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="notifications-outline" size={20} color="#fff" />
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={[s.title, { fontWeight: n.read ? '500' : '700' }]}>{n.title}</Text>
              {n.body ? <Text style={s.sub} numberOfLines={2}>{n.body}</Text> : null}
            </View>
            <Text style={s.sub}>{timeShort(n.created_at)}</Text>
          </Pressable>
        </SwipeRow>
      )} />
  )
}