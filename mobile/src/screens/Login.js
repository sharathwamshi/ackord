import React, { useState } from 'react'
import { Image, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native'
import Constants from 'expo-constants'
import { getServer, post, setServer } from '../api'
import { useApp } from '../store'
import { Button, C, Input, s } from '../ui'

export default function Login() {
  const { login } = useApp()
  const preset = Constants.expoConfig?.extra?.defaultServer || ''
  const [server, setSrv] = useState(getServer() || (preset.includes('YOUR-') ? '' : preset))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    setBusy(true); setError('')
    try {
      await setServer(server)
      login(await post('/api/auth/login', { email, password }))
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#fff' }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 28 }} keyboardShouldPersistTaps="handled">
        <View style={[s.row, { gap: 10, marginBottom: 28 }]}>
          <Image source={require('../../assets/logo-mark.png')} style={{ width: 48, height: 48 }} resizeMode="contain" />
          <Text style={{ fontSize: 26, fontWeight: '800', color: C.text }}>Ackord</Text>
        </View>
        <Text style={{ fontSize: 22, fontWeight: '700', color: C.text }}>Sign in</Text>
        <Text style={[s.sub, { marginTop: 4 }]}>Use the workspace address and email your admin gave you.</Text>
        <Text style={s.label}>Workspace address</Text>
        <Input value={server} onChangeText={setSrv} placeholder="ackord.acknowledgerfirst.com" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
        <Text style={s.label}>Email</Text>
        <Input value={email} onChangeText={setEmail} placeholder="you@company.com" autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
        <Text style={s.label}>Password</Text>
        <Input value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" onSubmitEditing={submit} />
        {error ? <Text style={s.error}>{error}</Text> : null}
        <Button title={busy ? 'Signing in…' : 'Sign in'} onPress={submit} disabled={busy || !server || !email || !password} style={{ marginTop: 20 }} />
        <Text style={[s.sub, { textAlign: 'center', marginTop: 24 }]}>New here? Ask your admin for an invite link. Forgot your password? Your admin can reset it.</Text>
        <Text style={[s.sub, { textAlign: 'center', marginTop: 28, fontSize: 12 }]}>Ackord by AcknowledgerFirst</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}
