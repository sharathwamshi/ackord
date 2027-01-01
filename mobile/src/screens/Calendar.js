import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, DeviceEventEmitter, Pressable, ScrollView, Text, View } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { get, post } from '../api'
import { useApp } from '../store'
import { usePull } from '../pull'
import { Avatar, Button, C, Input, s } from '../ui'

const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
const dayStart = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x }
const monday = (d) => addDays(dayStart(d), -((d.getDay() + 6) % 7))
const same = (a, b) => a.toDateString() === b.toDateString()
const utc = (d) => d.toISOString().replace('Z', '')
const hm = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const short = (d) => d.toLocaleDateString([], { day: 'numeric', month: 'short' })
const addMonths = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1)
const card = { backgroundColor: '#fff', borderRadius: 10, padding: 12 }

function Arrow({ label, onPress }) {
  return <Pressable onPress={onPress} style={{ paddingHorizontal: 14, paddingVertical: 4 }}><Text style={{ fontSize: 24, color: C.text }}>{label}</Text></Pressable>
}

function MonthGrid({ month, selected, onPick, marked = () => false }) {
  const first = monday(new Date(month.getFullYear(), month.getMonth(), 1))
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', backgroundColor: '#fff', borderRadius: 10, padding: 4 }}>
      {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((w) => <Text key={w} style={{ width: '14.28%', textAlign: 'center', color: C.text3, fontSize: 12, paddingVertical: 4 }}>{w}</Text>)}
      {Array.from({ length: 42 }, (_, i) => addDays(first, i)).map((d) => {
        const on = same(d, selected)
        return (
          <Pressable key={d.toISOString()} onPress={() => onPick(d)} style={{ width: '14.28%', alignItems: 'center', paddingVertical: 4 }}>
            <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? C.brand : 'transparent' }}>
              <Text style={{ color: on ? '#fff' : d.getMonth() === month.getMonth() ? C.text : C.text3 }}>{d.getDate()}</Text>
            </View>
            <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: marked(d) ? C.brand : 'transparent' }} />
          </Pressable>
        )
      })}
    </View>
  )
}

const HOUR = 56
const GUTTER = 44

// Hour grid like the web calendar. Meetings that overlap sit side by side.
function TimeGrid({ days, items, pull, onOpen }) {
  const ref = useRef(null)
  return (
    <View style={{ flex: 1, backgroundColor: '#fff', borderRadius: 12, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderColor: C.line, paddingLeft: GUTTER }}>
        {days.map((d) => {
          const today = same(d, new Date())
          return (
            <View key={d.toISOString()} style={{ flex: 1, alignItems: 'center', paddingVertical: 6, borderLeftWidth: 1, borderColor: C.line }}>
              <Text style={{ fontSize: 11, color: C.text3 }}>{d.toLocaleDateString([], { weekday: 'short' })}</Text>
              <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: today ? C.brand : 'transparent' }}>
                <Text style={{ fontSize: 16, fontWeight: '700', color: today ? '#fff' : C.text }}>{d.getDate()}</Text>
              </View>
            </View>
          )
        })}
      </View>
      <ScrollView ref={ref} refreshControl={pull} onLayout={() => ref.current.scrollTo({ y: HOUR * 8 - 10, animated: false })}>
        <View style={{ flexDirection: 'row', height: HOUR * 24 }}>
          <View style={{ width: GUTTER }}>
            {Array.from({ length: 23 }, (_, i) => i + 1).map((h) => (
              <Text key={h} style={{ position: 'absolute', top: h * HOUR - 7, right: 4, fontSize: 10, color: C.text3 }}>{h % 12 || 12} {h < 12 ? 'AM' : 'PM'}</Text>
            ))}
          </View>
          {days.map((d) => {
            const lanes = []
            const events = items.filter((m) => same(new Date(m.start_at), d)).sort((a, b) => new Date(a.start_at) - new Date(b.start_at)).map((m) => {
              const top = (new Date(m.start_at) - d) / 3600000
              const bottom = Math.min((new Date(m.end_at) - d) / 3600000, 24)
              let lane = lanes.findIndex((end) => end <= top)
              if (lane < 0) lane = lanes.length
              lanes[lane] = bottom
              return { m, top, bottom, lane }
            })
            return (
              <View key={d.toISOString()} style={{ flex: 1, borderLeftWidth: 1, borderColor: C.line }}>
                {Array.from({ length: 24 }, (_, h) => <View key={h} style={{ height: HOUR, borderBottomWidth: 1, borderColor: C.line }} />)}
                {events.map(({ m, top, bottom, lane }) => (
                  <Pressable key={m.id} onPress={() => onOpen(m.id)} style={{ position: 'absolute', top: top * HOUR, height: Math.max((bottom - top) * HOUR - 2, 20), left: `${(lane * 100) / lanes.length}%`, width: `${100 / lanes.length}%`, backgroundColor: C.brandSoft, borderLeftWidth: 3, borderLeftColor: C.brand, borderRadius: 4, padding: 2, overflow: 'hidden' }}>
                    <Text style={{ fontSize: days.length > 1 ? 9 : 13, fontWeight: '700', color: C.text }}>{m.title}</Text>
                    <Text style={{ fontSize: days.length > 1 ? 8 : 11, color: C.text2 }}>{hm(new Date(m.start_at))}</Text>
                  </Pressable>
                ))}
              </View>
            )
          })}
        </View>
      </ScrollView>
    </View>
  )
}

export function CalendarList({ navigation }) {
  const { on, refreshAll } = useApp()
  const [view, setView] = useState('week')
  const [date, setDate] = useState(dayStart(new Date()))
  const [items, setItems] = useState([])

  const from = view === 'day' ? date : view === 'week' ? monday(date) : monday(new Date(date.getFullYear(), date.getMonth(), 1))
  const length = view === 'day' ? 1 : view === 'week' ? 7 : 42
  const fromKey = from.getTime()
  const load = useCallback(() => {
    const start = new Date(fromKey)
    return get(`/api/meetings?from=${utc(start)}&to=${utc(addDays(start, length))}`).then(setItems).catch((e) => Alert.alert(e.message))
  }, [fromKey, length])
  const pull = usePull(async () => { await load(); await refreshAll() })
  useFocusEffect(useCallback(() => { load() }, [load]))
  useEffect(() => on('meetings:changed', load), [on, load])
  useEffect(() => { const sub = DeviceEventEmitter.addListener('app:refresh', load); return () => sub.remove() }, [load])

  const move = (n) => setDate(view === 'month' ? addMonths(date, n) : addDays(date, n * length))
  const title = view === 'day' ? date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    : view === 'week' ? `${short(from)} – ${short(addDays(from, 6))}`
      : date.toLocaleDateString([], { month: 'long', year: 'numeric' })
  const on_ = (d) => items.filter((m) => same(new Date(m.start_at), d))
  const days = view === 'week' ? Array.from({ length: 7 }, (_, i) => addDays(from, i)) : [date]

  const open = (id) => navigation.navigate('MeetingDetail', { id })
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, padding: 8, gap: 8 }}>
      <View style={[s.row, { gap: 8 }]}>
        {['day', 'week', 'month'].map((v) => <Button key={v} small title={v[0].toUpperCase() + v.slice(1)} kind={view === v ? 'primary' : 'plain'} onPress={() => setView(v)} style={{ flex: 1 }} />)}
      </View>
      <View style={[s.row, { alignItems: 'center' }]}>
        <Button small kind="plain" title="Today" onPress={() => setDate(dayStart(new Date()))} />
        <Arrow label="‹" onPress={() => move(-1)} />
        <Text style={{ flex: 1, textAlign: 'center', color: C.text2 }}>{title}</Text>
        <Arrow label="›" onPress={() => move(1)} />
      </View>
      <Button title="+ New meeting" onPress={() => navigation.navigate('NewMeeting', { date: date.toISOString() })} />
      {view !== 'month' ? <TimeGrid key={view} days={days} items={items} pull={pull} onOpen={open} /> : (
        <ScrollView refreshControl={pull} contentContainerStyle={{ gap: 10 }}>
          <MonthGrid month={date} selected={date} onPick={setDate} marked={(d) => on_(d).length > 0} />
          {days.map((d) => (
            <View key={d.toISOString()} style={{ gap: 6 }}>
              <Text style={{ fontWeight: '700', color: same(d, new Date()) ? C.brand : C.text2 }}>{d.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}</Text>
              {on_(d).length === 0 && <Text style={s.sub}>No meetings</Text>}
              {on_(d).map((m) => (
                <Pressable key={m.id} onPress={() => navigation.navigate('MeetingDetail', { id: m.id })} style={[card, { borderLeftWidth: 4, borderLeftColor: C.brand }]}>
                  <Text style={s.title}>{m.title}</Text>
                  <Text style={s.sub}>{hm(new Date(m.start_at))} – {hm(new Date(m.end_at))} · {m.organizer.name}</Text>
                </Pressable>
              ))}
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  )
}

function Check({ on }) {
  return (
    <View style={{ width: 22, height: 22, borderRadius: 5, borderWidth: 2, borderColor: on ? C.brand : C.text3, backgroundColor: on ? C.brand : '#fff', alignItems: 'center', justifyContent: 'center' }}>
      {on && <Text style={{ color: '#fff', fontSize: 13, fontWeight: '800' }}>✓</Text>}
    </View>
  )
}

// Times are minutes after midnight, in 15 minute steps.
function TimeRow({ label, value, onChange }) {
  const ref = useRef(null)
  const at = (min) => hm(new Date(2000, 0, 1, 0, min))
  return (
    <View>
      <Text style={s.label}>{label}: {at(value)}</Text>
      <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} onLayout={() => ref.current.scrollTo({ x: Math.max(0, (value / 15 - 1) * 90), animated: false })}>
        {Array.from({ length: 96 }, (_, i) => i * 15).map((min) => (
          <Pressable key={min} onPress={() => onChange(min)} style={{ width: 84, paddingVertical: 8, borderRadius: 8, alignItems: 'center', backgroundColor: value === min ? C.brand : '#fff' }}>
            <Text style={{ color: value === min ? '#fff' : C.text }}>{at(min)}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  )
}

export function NewMeeting({ route, navigation }) {
  const { people, user } = useApp()
  const now = new Date()
  const next = Math.min(Math.ceil((now.getHours() * 60 + now.getMinutes()) / 30) * 30, 23 * 60)
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(dayStart(new Date(route.params?.date || now)))
  const [month, setMonth] = useState(date)
  const [pickDate, setPickDate] = useState(false)
  const [start, setStart] = useState(next)
  const [end, setEnd] = useState(next + 30)
  const [q, setQ] = useState('')
  const [sel, setSel] = useState([])
  const [emails, setEmails] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)

  const shown = Object.values(people).filter((p) => p.id !== user.id && `${p.name} ${p.email}`.toLowerCase().includes(q.toLowerCase()))
  const allOn = shown.length > 0 && shown.every((p) => sel.includes(p.id))
  const toggleAll = () => setSel(allOn ? sel.filter((id) => !shown.some((p) => p.id === id)) : [...new Set([...sel, ...shown.map((p) => p.id)])])
  const toggle = (id) => setSel(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id])

  const send = async () => {
    if (end <= start) { Alert.alert('The end time must be after the start time.'); return }
    const at = (min) => { const d = new Date(date); d.setHours(0, min, 0, 0); return utc(d) }
    setBusy(true)
    try {
      await post('/api/meetings', {
        title, start_at: at(start), end_at: at(end), description, attendee_ids: sel,
        emails: emails.split(',').map((x) => x.trim()).filter(Boolean),
      })
      navigation.goBack()
    } catch (e) { Alert.alert('Not sent', e.message); setBusy(false) }
  }

  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, gap: 8 }} keyboardShouldPersistTaps="handled">
      <Text style={s.label}>Title</Text>
      <Input value={title} onChangeText={setTitle} placeholder="e.g. Weekly sync" />
      <Text style={s.label}>Date</Text>
      <Pressable onPress={() => setPickDate(!pickDate)} style={card}><Text style={{ color: C.text }}>📅 {date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</Text></Pressable>
      {pickDate && (
        <View>
          <View style={[s.row, { alignItems: 'center', justifyContent: 'space-between' }]}>
            <Arrow label="‹" onPress={() => setMonth(addMonths(month, -1))} />
            <Text style={s.title}>{month.toLocaleDateString([], { month: 'long', year: 'numeric' })}</Text>
            <Arrow label="›" onPress={() => setMonth(addMonths(month, 1))} />
          </View>
          <MonthGrid month={month} selected={date} onPick={(d) => { setDate(d); setPickDate(false) }} />
        </View>
      )}
      <TimeRow label="Starts" value={start} onChange={(v) => { setStart(v); setEnd(Math.min(v + 30, 23 * 60 + 45)) }} />
      <TimeRow label="Ends" value={Math.min(end, 23 * 60 + 45)} onChange={setEnd} />
      <Text style={s.label}>Invite people ({sel.length} selected)</Text>
      <Input value={q} onChangeText={setQ} placeholder="Add people from your organisation" />
      <View style={{ backgroundColor: '#fff', borderRadius: 10 }}>
        <Pressable onPress={toggleAll} style={[s.listRow, { gap: 10 }]}>
          <Check on={allOn} /><Text style={[s.title, { flex: 1 }]}>Select all</Text>
        </Pressable>
        <ScrollView style={{ maxHeight: 260 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
          {shown.map((p) => (
            <Pressable key={p.id} onPress={() => toggle(p.id)} style={[s.listRow, { gap: 10 }]}>
              <Check on={sel.includes(p.id)} />
              <Avatar user={p} size={34} presence={p.presence} />
              <View style={{ flex: 1 }}><Text style={s.title}>{p.name}</Text><Text style={s.sub}>{p.email}</Text></View>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      <Text style={s.label}>Invite guests by email (optional)</Text>
      <Input value={emails} onChangeText={setEmails} placeholder="client@company.com" autoCapitalize="none" keyboardType="email-address" />
      <Text style={s.sub}>Separate with commas. Guests join from the link without an account.</Text>
      <Text style={s.label}>Details (optional)</Text>
      <Input value={description} onChangeText={setDescription} placeholder="Agenda, notes…" multiline style={{ minHeight: 80, textAlignVertical: 'top' }} />
      <Button title={busy ? 'Sending…' : 'Send invite'} onPress={send} disabled={busy || !title.trim()} style={{ marginTop: 10 }} />
    </ScrollView>
  )
}