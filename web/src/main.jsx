import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppProvider, useApp } from './store'
import Shell from './components/Shell'
import { Spinner, Toasts } from './components/ui'
import { AcceptInvite, ForgotPassword, Login, ResetPassword, Signup } from './pages/Auth'
import Activity from './pages/Activity'
import Chat from './pages/Chat'
import Teams from './pages/Teams'
import Calendar from './pages/Calendar'
import Calls from './pages/Calls'
import Files from './pages/Files'
import Search from './pages/Search'
import Admin from './pages/Admin'
import Meeting, { GuestJoin } from './pages/Meeting'
import { Assistant } from './pages/AiPanel'
import './styles.css'

function Private({ children }) {
  const { session, booting } = useApp()
  if (booting) return <Spinner label="Loading Ackord…" />
  return session ? children : <Navigate to="/login" replace />
}
function Public({ children }) {
  const { session, booting } = useApp()
  if (booting) return <Spinner />
  return session ? <Navigate to="/app" replace /> : children
}
function AdminOnly({ children }) {
  const { user } = useApp()
  return user && user.role === 'admin' ? children : <Navigate to="/app" replace />
}

function App() {
  return (
    <>
      <Routes>
        <Route path="/login" element={<Public><Login /></Public>} />
        <Route path="/signup" element={<Public><Signup /></Public>} />
        <Route path="/forgot-password" element={<Public><ForgotPassword /></Public>} />
        <Route path="/reset-password/:token" element={<Public><ResetPassword /></Public>} />
        <Route path="/invite/:token" element={<Public><AcceptInvite /></Public>} />
        <Route path="/join/:code" element={<GuestJoin />} />
        <Route path="/app/meet/:id" element={<Private><Meeting /></Private>} />
        <Route path="/app" element={<Private><Shell /></Private>}>
          <Route index element={<Navigate to="/app/activity" replace />} />
          <Route path="activity" element={<Activity />} />
          <Route path="chat" element={<Chat />} />
          <Route path="chat/:id" element={<Chat />} />
          <Route path="teams" element={<Teams />} />
          <Route path="teams/c/:cid" element={<Teams />} />
          <Route path="calendar" element={<Calendar />} />
          <Route path="calls" element={<Calls />} />
          <Route path="files" element={<Files />} />
          <Route path="assistant" element={<Assistant />} />
          <Route path="search" element={<Search />} />
          <Route path="admin" element={<AdminOnly><Admin /></AdminOnly>} />
        </Route>
        <Route path="*" element={<Navigate to="/app" replace />} />
      </Routes>
      <Toasts />
    </>
  )
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AppProvider><App /></AppProvider>
    </BrowserRouter>
  </React.StrictMode>,
)
