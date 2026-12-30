import { createContext, useContext, useEffect, useState } from 'react'
import { collection, query, where, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase/config'
import { useAuth } from './AuthContext'

// One shared unread-count listener (previously each nav component kept its own).
// Uses the existing (recipientUid, read) index. Guests never open a listener.
const UnreadContext = createContext(0)

export function NotificationsProvider({ children }) {
  const { user } = useAuth()
  const uid = user ? user.uid : null
  const [unread, setUnread] = useState(0)

  useEffect(() => {
    if (!uid) { setUnread(0); return undefined }
    const q = query(collection(db, 'notifications'), where('recipientUid', '==', uid), where('read', '==', false))
    return onSnapshot(q, snap => setUnread(snap.size), () => setUnread(0))
  }, [uid])

  return <UnreadContext.Provider value={unread}>{children}</UnreadContext.Provider>
}

export function useUnreadCount() {
  return useContext(UnreadContext)
}
