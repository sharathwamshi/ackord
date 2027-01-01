import React, { useState } from 'react'
import { RefreshControl } from 'react-native'

// Pull-down-to-refresh control with a spinner that stays until the refresh finishes.
export function usePull(fn) {
  const [refreshing, setRefreshing] = useState(false)
  const onRefresh = async () => {
    setRefreshing(true)
    try { await fn() } catch (e) { /* ignore */ }
    setTimeout(() => setRefreshing(false), 400)
  }
  return <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
}