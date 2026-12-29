import React, { useEffect, useRef, useState } from 'react'
import { DeviceEventEmitter, Modal, Pressable, Text, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native'
import { createNativeStackNavigator } from '@react-navigation/native-stack'
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import * as Notifications from 'expo-notifications'
import { Ionicons } from '@expo/vector-icons'
import { post } from './src/api'
import { AppProvider, useApp } from './src/store'
import { Avatar, C, Loading } from './src/ui'
import Login from './src/screens/Login'
import { ChatList, Conversation, NewChat } from './src/screens/Chat'
import { Activity } from './src/screens/Activity'
import { CalendarList, NewMeeting } from './src/screens/Calendar'
import { Calls } from './src/screens/Calls'
import { CallHost, OpenCall } from './src/CallHost'
import { Profile } from './src/screens/Profile'
import { Channel, TeamsList } from './src/screens/Teams'
import { Assistant, Files, MeetingDetail, More, openLink } from './src/screens/Other'

const navRef = createNavigationContainerRef()
const Tab = createBottomTabNavigator()
const Root = createNativeStackNavigator()
const stackOpts = { headerTitleStyle: { fontWeight: '700' }, headerShadowVisible: false, contentStyle: { backgroundColor: C.bg } }

function makeStack(screens) {
  const S = createNativeStackNavigator()
  return function StackScreen() {
    return <S.Navigator screenOptions={stackOpts}>{screens.map(([name, comp, title]) => <S.Screen key={name} name={name} component={comp} options={{ title }} />)}</S.Navigator>
  }
}
const ActivityStack = makeStack([['Activity', Activity, 'Activity']])
const ChatStack = makeStack([['Chats', ChatList, 'Chat'], ['Conversation', Conversation, 'Chat'], ['NewChat', NewChat, 'New chat']])
const TeamsStack = makeStack([['Teams', TeamsList, 'Teams'], ['Channel', Channel, 'Channel']])
const CalendarStack = makeStack([['Calendar', CalendarList, 'Calendar'], ['MeetingDetail', MeetingDetail, 'Meeting'], ['NewMeeting', NewMeeting, 'New meeting']])
const MoreStack = makeStack([['More', More, 'More'], ['Calls', Calls, 'Calls'], ['Files', Files, 'Files'], ['Assistant', Assistant, 'Assistant'], ['Profile', Profile, 'Edit profile']])

const ICON = { ActivityTab: 'notifications', ChatTab: 'chatbubble-ellipses', TeamsTab: 'people', CalendarTab: 'calendar', MoreTab: 'menu' }
const TAB_GREY = '#6B7280'

function Tabs() {
  const { badges } = useApp()
  const badge = { ActivityTab: badges.activity, ChatTab: badges.chat, TeamsTab: badges.teams }
  return (
    <Tab.Navigator screenOptions={({ route }) => ({
      headerShown: false, tabBarHideOnKeyboard: true, tabBarActiveTintColor: TAB_GREY, tabBarInactiveTintColor: TAB_GREY,
      // Same grey everywhere. The tab you are on has a filled icon, the others an outline.
      tabBarIcon: ({ focused }) => <Ionicons name={focused || route.name === 'MoreTab' ? ICON[route.name] : `${ICON[route.name]}-outline`} size={23} color={TAB_GREY} />,
      tabBarBadge: badge[route.name] > 0 ? badge[route.name] : undefined,
      tabBarBadgeStyle: { backgroundColor: C.danger, fontSize: 10 },
    })}>
      <Tab.Screen name="ActivityTab" component={ActivityStack} options={{ title: 'Activity' }} />
      <Tab.Screen name="ChatTab" component={ChatStack} options={{ title: 'Chat' }} />
      <Tab.Screen name="TeamsTab" component={TeamsStack} options={{ title: 'Teams' }} />
      <Tab.Screen name="CalendarTab" component={CalendarStack} options={{ title: 'Calendar' }} />
      <Tab.Screen name="MoreTab" component={MoreStack} options={{ title: 'More' }} />
    </Tab.Navigator>
  )
}

function IncomingCall() {
  const { incomingCall, setIncomingCall } = useApp()
  useEffect(() => {
    if (!incomingCall) return
    const t = setTimeout(() => setIncomingCall(null), 35000)
    return () => clearTimeout(t)
  }, [incomingCall, setIncomingCall])
  if (!incomingCall) return null
  const c = incomingCall
  return (
    <Modal transparent animationType="fade" visible>
      <View style={{ flex: 1, backgroundColor: 'rgba(17,19,24,.94)', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
        <Avatar user={c.caller} size={96} />
        <Text style={{ color: '#fff', fontSize: 24, fontWeight: '700' }}>{c.caller.name}</Text>
        <Text style={{ color: '#B9BECC', fontSize: 15 }}>Incoming {c.video ? 'video' : 'audio'} call…</Text>
        <View style={{ flexDirection: 'row', gap: 60, marginTop: 40 }}>
          <Pressable onPress={() => { post(`/api/calls/${c.meeting_id}/decline`).catch(() => {}); setIncomingCall(null) }}
            style={{ width: 70, height: 70, borderRadius: 35, backgroundColor: C.danger, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 28 }}>✕</Text></Pressable>
          <Pressable onPress={() => { setIncomingCall(null); navRef.navigate('Meeting', { id: c.meeting_id, video: c.video }) }}
            style={{ width: 70, height: 70, borderRadius: 35, backgroundColor: C.ok, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 28 }}>{c.video ? '📹' : '📞'}</Text></Pressable>
        </View>
      </View>
    </Modal>
  )
}

function Main() {
  const { session, booting } = useApp()
  const pending = useRef(null)
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const link = r.notification.request.content.data && r.notification.request.content.data.link
      if (!link) return
      if (navRef.isReady()) openLink(navRef, link); else pending.current = link
    })
    return () => sub.remove()
  }, [])
  if (booting) return <Loading />
  return (
    <NavigationContainer ref={navRef} onReady={() => { if (pending.current) { openLink(navRef, pending.current); pending.current = null } }}>
      <Root.Navigator screenOptions={{ headerShown: false }}>
        {session ? (
          <>
            <Root.Screen name="Main" component={Tabs} />
            <Root.Screen name="Meeting" component={OpenCall} options={{ presentation: 'transparentModal', animation: 'none' }} />
          </>
        ) : <Root.Screen name="Login" component={Login} />}
      </Root.Navigator>
      {session && <CallHost />}
      {session && <IncomingCall />}
    </NavigationContainer>
  )
}

export default function App() {
  const [appKey, setAppKey] = useState(0)
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener('app:restart', () => setAppKey((k) => k + 1))
    return () => sub.remove()
  }, [])
  return (
    <SafeAreaProvider>
      <AppProvider key={appKey}>
        <StatusBar style="dark" />
        <Main />
      </AppProvider>
    </SafeAreaProvider>
  )
}