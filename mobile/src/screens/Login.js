import React, { useState } from 'react'
import { Alert, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native'
import Constants from 'expo-constants'
import { Ionicons } from '@expo/vector-icons'
import { getServer, post, setServer } from '../api'
import { useApp } from '../store'
import { Button, C, Input, s } from '../ui'

export default function Login() {
  const { login } = useApp()
  const preset = Constants.expoConfig?.extra?.defaultServer || ''
  const [server, setSrv] = useState(getServer() || (preset.includes('YOUR-') ? '' : preset))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)
  const [forgot, setForgot] = useState(false)

  const submit = async () => {
    setBusy(true); setError('')
    try {
      await setServer(server)
      login(await post('/api/auth/login', { email, password }))
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  const sendReset = async () => {
    if (busy || !server || !email.trim()) return
    setBusy(true); setError(''); setInfo('')
    try {
      await setServer(server)
      const r = await post('/api/auth/forgot-password', { email: email.trim() })
      const message = r?.message || 'If an account exists for this email, a reset link has been sent.'
      setInfo(message)
      Alert.alert('Check your email', message, [{ text: 'OK', onPress: () => switchMode(false) }])
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  const switchMode = (value) => { setForgot(value); setError(''); setInfo(''); setPassword(''); setShowPassword(false) }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#fff' }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 28 }} keyboardShouldPersistTaps="handled">
        <View style={[s.row, { gap: 10, marginBottom: 28 }]}>
          <Image source={require('../../assets/logo-mark.png')} style={{ width: 48, height: 48 }} resizeMode="contain" />
          <Text style={{ fontSize: 26, fontWeight: '800', color: C.text }}>Ackord</Text>
        </View>
        <Text style={{ fontSize: 22, fontWeight: '700', color: C.text }}>{forgot ? 'Forgot password?' : 'Sign in'}</Text>
        <Text style={[s.sub, { marginTop: 4 }]}>{forgot ? 'Enter your work email to receive a reset link.' : 'Use the workspace address and email your admin gave you.'}</Text>
        <Text style={s.label}>Workspace address</Text>
        <Input value={server} onChangeText={setSrv} placeholder="ackord.acknowledgerfirst.com" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
        <Text style={s.label}>Email</Text>
        <Input value={email} onChangeText={setEmail} placeholder="you@company.com" autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
        {!forgot && (
          <View>
            <Text style={s.label}>Password</Text>
            <View style={{ justifyContent: 'center' }}>
              <Input value={password} onChangeText={setPassword} secureTextEntry={!showPassword} autoCapitalize="none" autoCorrect={false} autoComplete="password" onSubmitEditing={submit} style={{ paddingRight: 48 }} />
              <Pressable onPress={() => setShowPassword((v) => !v)} accessibilityLabel={showPassword ? 'Hide password' : 'Show password'} style={{ position: 'absolute', right: 4, padding: 10 }}>
                <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={22} color="#6B7280" />
              </Pressable>
            </View>
            <Pressable onPress={() => switchMode(true)} style={{ alignSelf: 'flex-end', paddingVertical: 10 }}>
              <Text style={{ color: C.brand, fontWeight: '600' }}>Forgot password?</Text>
            </Pressable>
          </View>
        )}
        {error ? <Text style={s.error}>{error}</Text> : null}
        {info ? <Text style={[s.sub, { marginTop: 12 }]}>{info}</Text> : null}
        {forgot ? (
          <>
            <Button title={busy ? 'Sending…' : 'Send reset link'} onPress={sendReset} disabled={busy || !server || !email.trim()} style={{ marginTop: 20 }} />
            <Pressable onPress={() => switchMode(false)} style={{ alignSelf: 'center', paddingVertical: 14 }}>
              <Text style={{ color: C.brand, fontWeight: '600' }}>← Back to sign in</Text>
            </Pressable>
          </>
        ) : (
          <Button title={busy ? 'Signing in…' : 'Sign in'} onPress={submit} disabled={busy || !server || !email || !password} style={{ marginTop: 10 }} />
        )}
        <Text style={[s.sub, { textAlign: 'center', marginTop: 24 }]}>New here? Ask your admin for an invite link.</Text>
        <Text style={[s.sub, { textAlign: 'center', marginTop: 28, fontSize: 12 }]}>Ackord by AcknowledgerFirst</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}