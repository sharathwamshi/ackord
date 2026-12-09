import React from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'

export const C = {
  brand: '#4F46E5', brandSoft: '#EEEDFC', bg: '#F5F6FA', surface: '#FFFFFF', line: '#E6E8EF',
  text: '#1F2330', text2: '#5B6275', text3: '#8A90A2', danger: '#DC2626', ok: '#16A34A',
}
export const PRESENCE = {
  available: ['Available', '#16A34A'], busy: ['Busy', '#DC2626'], dnd: ['Do not disturb', '#DC2626'],
  brb: ['Be right back', '#F59E0B'], away: ['Away', '#F59E0B'], offline: ['Offline', '#94A3B8'],
}

export function initials(n = '') {
  const p = n.trim().split(/\s+/)
  return ((p[0] || '')[0] || '').toUpperCase() + ((p[1] || '')[0] || '').toUpperCase()
}

export function Avatar({ user, size = 36, presence }) {
  if (!user) return null
  const pres = presence && PRESENCE[presence]
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: user.avatar_color || C.brand, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#fff', fontWeight: '700', fontSize: size * 0.38 }}>{initials(user.name)}</Text>
      {pres && <View style={{ position: 'absolute', right: -1, bottom: -1, width: size * 0.32, height: size * 0.32, borderRadius: size, backgroundColor: pres[1], borderWidth: 2, borderColor: '#fff' }} />}
    </View>
  )
}

export function Button({ title, onPress, kind = 'primary', disabled, style, small }) {
  const primary = kind === 'primary'
  return (
    <Pressable onPress={onPress} disabled={disabled}
      style={({ pressed }) => [s.btn, small && s.btnSm, primary ? s.btnPrimary : s.btnPlain, kind === 'danger' && { borderColor: '#F5C2C2' }, (pressed || disabled) && { opacity: 0.65 }, style]}>
      <Text style={[s.btnText, primary && { color: '#fff' }, kind === 'danger' && { color: C.danger }, small && { fontSize: 13 }]}>{title}</Text>
    </Pressable>
  )
}

export function Input(props) {
  return <TextInput placeholderTextColor={C.text3} {...props} style={[s.input, props.style]} />
}

export function Loading() {
  return <View style={s.center}><ActivityIndicator color={C.brand} /></View>
}

export function Empty({ title, text, children }) {
  return (
    <View style={[s.center, { padding: 32 }]}>
      <Text style={{ fontSize: 17, fontWeight: '600', color: C.text, marginBottom: 6 }}>{title}</Text>
      {text ? <Text style={{ color: C.text3, textAlign: 'center', marginBottom: 14 }}>{text}</Text> : null}
      {children}
    </View>
  )
}

export function timeShort(iso) {
  if (!iso) return ''
  const d = new Date(iso), now = new Date()
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  if (now - d < 6 * 864e5) return d.toLocaleDateString([], { weekday: 'short' })
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' })
}

export const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  btn: { height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, borderWidth: 1 },
  btnSm: { height: 34, paddingHorizontal: 12 },
  btnPrimary: { backgroundColor: C.brand, borderColor: C.brand },
  btnPlain: { backgroundColor: C.surface, borderColor: C.line },
  btnText: { fontWeight: '600', fontSize: 15, color: C.text },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, fontSize: 15, color: C.text, backgroundColor: C.surface },
  row: { flexDirection: 'row', alignItems: 'center' },
  listRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, backgroundColor: C.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line, gap: 12 },
  title: { fontSize: 15, fontWeight: '600', color: C.text },
  sub: { fontSize: 13, color: C.text3 },
  badge: { backgroundColor: C.brand, borderRadius: 10, minWidth: 20, height: 20, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  label: { fontSize: 13, fontWeight: '600', color: C.text2, marginBottom: 6, marginTop: 12 },
  error: { backgroundColor: '#FEF2F2', color: C.danger, padding: 10, borderRadius: 8, marginTop: 12, overflow: 'hidden' },
})
