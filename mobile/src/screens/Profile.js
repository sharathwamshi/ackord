import React, { useState } from 'react'
import { Alert, Pressable, ScrollView, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { patch, post } from '../api'
import { useApp } from '../store'
import { Button, C, Input, s } from '../ui'

function PasswordInput({ label, value, onChange }) {
  const [show, setShow] = useState(false)
  return (
    <View>
      <Text style={s.label}>{label}</Text>
      <View style={{ justifyContent: 'center' }}>
        <Input value={value} onChangeText={onChange} secureTextEntry={!show} autoCapitalize="none" autoCorrect={false} style={{ paddingRight: 48 }} />
        <Pressable onPress={() => setShow(!show)} accessibilityLabel={show ? 'Hide password' : 'Show password'} style={{ position: 'absolute', right: 4, padding: 10 }}>
          <Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={22} color="#6B7280" />
        </Pressable>
      </View>
    </View>
  )
}

export function Profile({ navigation }) {
  const { user, updateUser } = useApp()
  const [f, setF] = useState({ name: user.name, title: user.title || '', phone: user.phone || '', status_message: user.status_message || '' })
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' })
  const [busy, setBusy] = useState(false)
  const save = async () => { try { updateUser(await patch('/api/auth/me', f)); navigation.goBack() } catch (e) { Alert.alert(e.message) } }

  const mismatch = pw.confirm.length > 0 && pw.confirm !== pw.next
  const ready = pw.current && pw.next.length >= 8 && pw.next === pw.confirm && !busy
  const changePassword = async () => {
    setBusy(true)
    try {
      await post('/api/auth/change-password', { current: pw.current, new: pw.next })
      setPw({ current: '', next: '', confirm: '' })
      Alert.alert('Password changed.')
    } catch (e) { Alert.alert('Password not changed', e.message) } finally { setBusy(false) }
  }

  return (
    <ScrollView style={{ backgroundColor: C.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 48 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      {[['name', 'Full name'], ['title', 'Job title'], ['phone', 'Phone'], ['status_message', 'Status message']].map(([k, l]) => (
        <View key={k}><Text style={s.label}>{l}</Text><Input value={f[k]} onChangeText={(v) => setF({ ...f, [k]: v })} /></View>
      ))}
      <Button title="Save" onPress={save} style={{ marginTop: 20 }} />

      <Text style={{ fontSize: 18, fontWeight: '700', color: C.text, marginTop: 32 }}>Change password</Text>
      <PasswordInput label="Current password" value={pw.current} onChange={(current) => setPw({ ...pw, current })} />
      <PasswordInput label="New password" value={pw.next} onChange={(next) => setPw({ ...pw, next })} />
      <Text style={[s.sub, { marginTop: 4 }]}>At least 8 characters</Text>
      <PasswordInput label="Re-enter new password" value={pw.confirm} onChange={(confirm) => setPw({ ...pw, confirm })} />
      {mismatch && <Text style={{ color: C.danger, marginTop: 4 }}>Passwords do not match</Text>}
      <Button title={busy ? 'Changing…' : 'Change password'} onPress={changePassword} disabled={!ready} style={{ marginTop: 20 }} />
    </ScrollView>
  )
}