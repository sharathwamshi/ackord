import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Animated, BackHandler, DeviceEventEmitter, FlatList, NativeModules, PanResponder, PermissionsAndroid, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Clipboard from 'expo-clipboard'
import { get, post } from './api'
import { useApp } from './store'
import { Avatar, Button } from './ui'
import { Composer, MessageRow, Screen } from './messages'

// Expo Go doesn't include WebRTC, so the call libraries are loaded only in a real build.
// This is the same test the WebRTC library makes before it throws.
const inExpoGo = !NativeModules.LKRNWebRTCModule
const { AudioSession, isTrackReference, LiveKitRoom, registerGlobals, useLocalParticipant, useTracks, VideoTrack } = inExpoGo ? {} : require('@livekit/react-native')
const { DisconnectReason, Track } = inExpoGo ? {} : require('livekit-client')
if (!inExpoGo) registerGlobals()

const BOX_W = 260
const BOX_H = 230
const ROOM_OPTIONS = { adaptiveStream: { pixelDensity: 'screen' }, dynacast: true }

// The "Meeting" route. It only hands the call to CallHost, so the call isn't tied to a screen.
export function OpenCall({ route, navigation }) {
  useEffect(() => {
    if (inExpoGo) Alert.alert('Calls need the APK', "Calls don't work in Expo Go. Install the app build to test them.")
    else DeviceEventEmitter.emit('call:open', route.params)
    navigation.goBack()
  }, [route.params, navigation])
  return null
}

function Round({ icon, label, onPress, color, size = 54 }) {
  return (
    <Pressable onPress={onPress} accessibilityLabel={label} style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: color || 'rgba(255,255,255,.18)' }}>
      <Ionicons name={icon} size={size * 0.46} color="#fff" />
    </Pressable>
  )
}

const OUTPUTS = {
  speaker: ['Speaker', 'volume-high'], earpiece: ['Phone', 'call'], headset: ['Headphones', 'headset'], bluetooth: ['Bluetooth', 'bluetooth'],
}

function Tile({ track, style, fit = 'cover', mirror }) {
  const p = track.participant
  const sharing = track.source === Track.Source.ScreenShare
  const hasVideo = isTrackReference(track) && !track.publication.isMuted && !(sharing && p.isLocal)
  return (
    <View style={[{ backgroundColor: '#1F2129', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, style]}>
      {hasVideo ? <VideoTrack trackRef={track} style={StyleSheet.absoluteFill} objectFit={sharing ? 'contain' : fit} mirror={mirror && p.isLocal} />
        : <Text style={{ color: '#fff', fontWeight: '700', padding: 8, textAlign: 'center' }}>{sharing && p.isLocal ? 'You are sharing your screen' : p.name || 'Participant'}</Text>}
    </View>
  )
}

// Chat shown over the call. The call keeps running underneath.
function CallChat({ meeting, onClose }) {
  const { on } = useApp()
  const insets = useSafeAreaInsets()
  const [msgs, setMsgs] = useState(null)
  const target = meeting.conversation_id ? { conversation_id: meeting.conversation_id } : { channel_id: meeting.channel_id }
  const path = meeting.conversation_id ? `/api/conversations/${meeting.conversation_id}/messages` : `/api/channels/${meeting.channel_id}/messages`
  const load = useCallback(() => get(path).then((d) => setMsgs(d.messages || d)).catch((e) => { setMsgs((l) => l || []); Alert.alert(e.message) }), [path])
  useEffect(() => { load() }, [load])
  useEffect(() => on('message:new', load), [on, load])
  useEffect(() => on('message:update', load), [on, load])
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true })
    return () => sub.remove()
  }, [onClose])
  // White behind the status bar and the phone's buttons, with the chat kept between them.
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#fff', paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', padding: 14, backgroundColor: '#fff' }}>
        <Text style={{ flex: 1, fontSize: 17, fontWeight: '700', color: '#111318' }}>Messages</Text>
        <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Close messages"><Ionicons name="close" size={24} color="#6B7280" /></Pressable>
      </View>
      <Screen>
        {/* Newest at the bottom: the list is flipped, so the data is reversed. */}
        <FlatList inverted data={[...(msgs || [])].filter((m) => m.kind !== 'call').reverse()} keyExtractor={(m) => String(m.id)} keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => <MessageRow m={item} navigation={{ navigate: () => {} }} bubble />} />
        <Composer target={target} onSent={load} />
      </Screen>
    </View>
  )
}

// Pick colleagues and send each one the invite link in a private chat.
function AddPeople({ meeting, onClose }) {
  const { people, user } = useApp()
  const insets = useSafeAreaInsets()
  const [sel, setSel] = useState([])
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true })
    return () => sub.remove()
  }, [onClose])
  const send = async () => {
    setBusy(true)
    const failed = []
    for (const id of sel) {
      try {
        const chat = await post('/api/conversations', { user_ids: [id] })
        await post(`/api/conversations/${chat.id}/messages`, { body: `Please join my call: ${meeting.join_url}` })
      } catch (e) { failed.push(people[id]?.name || id) }
    }
    Alert.alert(failed.length ? `Couldn't invite: ${failed.join(', ')}` : 'Invite sent.')
    onClose()
  }
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#fff', paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', padding: 14 }}>
        <Text style={{ flex: 1, fontSize: 17, fontWeight: '700', color: '#111318' }}>Add people</Text>
        <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Close"><Ionicons name="close" size={24} color="#6B7280" /></Pressable>
      </View>
      <FlatList data={Object.values(people).filter((p) => p.id !== user.id).sort((a, b) => a.name.localeCompare(b.name))} keyExtractor={(p) => String(p.id)} extraData={sel}
        renderItem={({ item: p }) => (
          <Pressable onPress={() => setSel(sel.includes(p.id) ? sel.filter((x) => x !== p.id) : [...sel, p.id])} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 }}>
            <Avatar user={p} size={36} presence={p.presence} />
            <Text style={{ flex: 1, fontSize: 15, color: '#111318' }}>{p.name}</Text>
            <Ionicons name={sel.includes(p.id) ? 'checkbox' : 'square-outline'} size={24} color={sel.includes(p.id) ? '#4F46E5' : '#6B7280'} />
          </Pressable>
        )} />
      <Button title={busy ? 'Sending…' : `Send invite (${sel.length})`} onPress={send} disabled={busy || !sel.length} style={{ margin: 16 }} />
    </View>
  )
}

function Stage({ small, onExpand, onEnd, panHandlers, meeting, onChat, onMinimise, onAdd }) {
  const [front, setFront] = useState(true)
  const [output, setOutput] = useState(null)
  const tracks = useTracks([{ source: Track.Source.Camera, withPlaceholder: true }, { source: Track.Source.ScreenShare, withPlaceholder: false }])
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled, isScreenShareEnabled } = useLocalParticipant()
  // Screen share first, then other people, then yourself.
  const score = (t) => (t.participant.isLocal ? 0 : 2) + (t.source === Track.Source.ScreenShare && !t.participant.isLocal ? 4 : 0)
  const [main, ...rest] = [...tracks].sort((a, b) => score(b) - score(a))
  const run = (action) => action().catch((e) => Alert.alert('Could not do that', e.message))
  const mic = () => run(() => localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled))
  const cam = () => run(() => localParticipant.setCameraEnabled(!isCameraEnabled))
  const share = () => run(() => localParticipant.setScreenShareEnabled(!isScreenShareEnabled))
  const size = small ? 34 : 48
  const hasChat = !!(meeting.conversation_id || meeting.channel_id)
  const flip = () => run(async () => {
    const track = localParticipant.getTrackPublication(Track.Source.Camera)?.videoTrack
    if (!track || !isCameraEnabled) { Alert.alert('Turn the camera on first.'); return }
    await track.restartTrack({ facingMode: front ? 'environment' : 'user' })
    setFront(!front)
  })
  // Lists only what is available right now: speaker, phone, headphones, Bluetooth.
  const chooseAudio = () => run(async () => {
    const outputs = await AudioSession.getAudioOutputs()
    const pick = (id) => run(async () => { await AudioSession.selectAudioOutput(id); setOutput(id) })
    // Android alerts hold three buttons at most, so further choices go on a second page.
    const page = (list) => Alert.alert('Audio output', undefined, [
      ...list.slice(0, list.length > 3 ? 2 : 3).map((id) => ({ text: OUTPUTS[id]?.[0] || id, onPress: () => pick(id) })),
      ...(list.length > 3 ? [{ text: 'More', onPress: () => page(list.slice(2)) }] : []),
    ], { cancelable: true })
    page(outputs)
  })
  const copy = () => run(async () => { await Clipboard.setStringAsync(meeting.join_url); Alert.alert('Invite link copied', meeting.join_url) })

  return (
    <View style={{ flex: 1 }}>
      {!small && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 }}>
          <Round size={38} label="Minimize call" icon="contract" onPress={onMinimise} />
          <View style={{ flex: 1 }} />
          <Round size={38} label="Add people" icon="person-add" onPress={onAdd} />
          <Round size={38} label="Copy invite link" icon="link" onPress={copy} />
          {hasChat && <Round size={38} label="Chat" icon="chatbubble-ellipses" onPress={onChat} />}
        </View>
      )}
      <View style={{ flex: 1 }} {...(small ? panHandlers : {})}>
        {main ? <Tile track={main} style={{ flex: 1 }} mirror={front} /> : null}
      </View>
      {!small && rest.length > 0 && (
        <ScrollView horizontal style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, padding: 8 }}>
          {rest.map((t) => <Tile key={`${t.participant.identity}-${t.source}`} track={t} mirror={front} style={{ width: 100, height: 140, borderRadius: 10 }} />)}
        </ScrollView>
      )}
      <View style={{ flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'center', paddingVertical: small ? 8 : 16 }}>
        <Round size={size} label="Microphone" icon={isMicrophoneEnabled ? 'mic' : 'mic-off'} color={isMicrophoneEnabled ? undefined : '#D92D20'} onPress={mic} />
        <Round size={size} label="Camera" icon={isCameraEnabled ? 'videocam' : 'videocam-off'} color={isCameraEnabled ? undefined : '#D92D20'} onPress={cam} />
        <Round size={size} label="Share screen" icon="share-outline" color={isScreenShareEnabled ? '#4F46E5' : undefined} onPress={share} />
        {!small && <Round size={size} label="Switch camera" icon="camera-reverse" onPress={flip} />}
        {!small && <Round size={size} label="Audio output" icon={OUTPUTS[output]?.[1] || 'volume-high'} onPress={chooseAudio} />}
        {small && hasChat && <Round size={size} label="Chat" icon="chatbubble-ellipses" onPress={onChat} />}
        {small && <Round size={size} label="Full screen" icon="expand" onPress={onExpand} />}
        <Round size={size} label="End call" icon="call" color="#D92D20" onPress={onEnd} />
      </View>
    </View>
  )
}

function Call({ id, video, onEnd, ...stage }) {
  const [join, setJoin] = useState(null)
  const [chat, setChat] = useState(false)
  const [adding, setAdding] = useState(false)
  const closeAdd = useCallback(() => setAdding(false), [])
  const closeChat = useCallback(() => setChat(false), [])
  // These must stay the same function on every render, or LiveKit tries to connect again.
  const endRef = useRef(onEnd)
  endRef.current = onEnd
  const connected = useCallback(() => { post(`/api/meetings/${id}/joined`).catch(() => {}) }, [id])
  const disconnected = useCallback((reason) => {
    // Say why, unless you ended the call yourself.
    if (reason !== DisconnectReason.CLIENT_INITIATED) Alert.alert('Call disconnected', `Reason: ${DisconnectReason[reason] || 'unknown'}`)
    endRef.current()
  }, [])
  const failed = useCallback((e) => Alert.alert('Call problem', e.message), [])

  useEffect(() => {
    let alive = true
    const start = async () => {
      if (Platform.OS === 'android') await PermissionsAndroid.requestMultiple([PermissionsAndroid.PERMISSIONS.CAMERA, PermissionsAndroid.PERMISSIONS.RECORD_AUDIO])
      await AudioSession.startAudioSession()
      const data = await post(`/api/meetings/${id}/join`)
      if (alive) setJoin(data)
    }
    start().catch((e) => { Alert.alert('Could not join', e.message); onEnd() })
    return () => { alive = false; AudioSession.stopAudioSession() }
  }, [id])

  if (!join) return <Text style={{ color: '#fff', textAlign: 'center', marginTop: 40 }}>Connecting…</Text>
  return (
    <LiveKitRoom serverUrl={join.url} token={join.token} connect audio video={!!video} options={ROOM_OPTIONS}
      onConnected={connected} onDisconnected={disconnected} onError={failed}>
      <Stage onEnd={onEnd} meeting={join.meeting} onChat={() => { stage.onExpand(); setChat(true) }} onAdd={() => setAdding(true)} {...stage} />
      {chat && !stage.small && <CallChat meeting={join.meeting} onClose={closeChat} />}
      {adding && !stage.small && <AddPeople meeting={join.meeting} onClose={closeAdd} />}
    </LiveKitRoom>
  )
}

// Keeps the call above the app: full screen, or a small box you can drag around.
export function CallHost() {
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const [call, setCall] = useState(null)
  const [small, setSmall] = useState(false)
  const pos = useRef(new Animated.ValueXY()).current
  const at = useRef({ x: 0, y: 0 })
  const area = useRef({})
  area.current = { maxX: width - BOX_W - 8, maxY: height - BOX_H - insets.bottom - 60, minY: insets.top + 8 }

  const minimise = () => {
    at.current = { x: area.current.maxX, y: area.current.maxY }
    pos.setValue(at.current)
    setSmall(true)
  }

  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderMove: (_, g) => pos.setValue({ x: at.current.x + g.dx, y: at.current.y + g.dy }),
    onPanResponderRelease: (_, g) => {
      if (Math.abs(g.dx) < 6 && Math.abs(g.dy) < 6) { setSmall(false); return }
      const { maxX, maxY, minY } = area.current
      at.current = { x: Math.min(maxX, Math.max(8, at.current.x + g.dx)), y: Math.min(maxY, Math.max(minY, at.current.y + g.dy)) }
      pos.setValue(at.current)
    },
  })).current

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener('call:open', (params) => {
      setCall((current) => (current && current.id === params.id ? current : params))
      setSmall(false)
    })
    return () => sub.remove()
  }, [])

  useEffect(() => {
    if (!call || small) return undefined
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { minimise(); return true })
    return () => sub.remove()
  }, [call, small])

  if (!call) return null
  const end = () => { setCall(null); setSmall(false) }
  return (
    <Animated.View style={small
      ? { position: 'absolute', left: 0, top: 0, width: BOX_W, height: BOX_H, borderRadius: 14, overflow: 'hidden', elevation: 12, backgroundColor: '#111318', transform: pos.getTranslateTransform() }
      : [StyleSheet.absoluteFill, { backgroundColor: '#111318', paddingTop: insets.top, paddingBottom: insets.bottom, transform: [{ translateX: 0 }, { translateY: 0 }] }]}>
      <Call key={call.id} id={call.id} video={call.video} onEnd={end} small={small} onExpand={() => setSmall(false)} onMinimise={minimise} panHandlers={pan.panHandlers} />
    </Animated.View>
  )
}