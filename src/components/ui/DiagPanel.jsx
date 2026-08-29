// DiagPanel — developer diagnostic overlay
// Shows Firebase/Auth/Profile/Data status in real time
// Enabled via URL hash: #debug  (e.g. https://yoursite/#debug)
// Or localStorage: localStorage.setItem('snxDebug', '1')

import { useState, useEffect } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { db, auth } from '../../firebase/config'
import { doc, getDoc } from 'firebase/firestore'

const isDebugMode = () =>
  window.location.hash.includes('debug') ||
  localStorage.getItem('snxDebug') === '1'

export default function DiagPanel() {
  const { user, profile, profileError, loading } = useAuth()
  const [show, setShow] = useState(false)
  const [firestoreStatus, setFirestoreStatus] = useState('CHECKING')
  const [profileStatus, setProfileStatus] = useState('IDLE')
  const [minimized, setMinimized] = useState(false)

  useEffect(() => {
    setShow(isDebugMode())
  }, [])

  // Test raw Firestore connectivity
  useEffect(() => {
    if (!show) return
    setFirestoreStatus('CHECKING')
    const testRef = doc(db, '_diag_', '_ping_')
    getDoc(testRef)
      .then(() => setFirestoreStatus('CONNECTED'))
      .catch(err => {
        const code = err?.code || ''
        if (code === 'permission-denied') setFirestoreStatus('CONNECTED (rules active)')
        else if (err?.message?.includes('not exist')) setFirestoreStatus('ERROR: DATABASE NOT CREATED')
        else setFirestoreStatus(`ERROR: ${code || err?.message || 'unknown'}`)
      })
  }, [show, user?.uid])

  // Test profile read
  useEffect(() => {
    if (!show || !user) { setProfileStatus('NO USER'); return }
    setProfileStatus('CHECKING')
    const ref = doc(db, 'users', user.uid)
    getDoc(ref)
      .then(snap => {
        if (snap.exists()) setProfileStatus('EXISTS ✓')
        else setProfileStatus('DOES NOT EXIST')
      })
      .catch(err => {
        const code = err?.code || ''
        if (code === 'permission-denied') setProfileStatus('PERMISSION DENIED')
        else if (err?.message?.includes('not exist')) setProfileStatus('DATABASE NOT CREATED')
        else setProfileStatus(`ERROR: ${code || err?.message}`)
      })
  }, [show, user?.uid])

  // Log to console whenever user changes
  useEffect(() => {
    if (!user) return
    console.group('%c[SNX DIAG] Auth State', 'color:#00aaff;font-weight:bold')
    console.log('AUTH SUCCESS')
    console.log('UID:', user.uid)
    console.log('EMAIL:', user.email)
    console.log('DISPLAY NAME:', user.displayName)
    console.log('PROFILE PATH:', `users/${user.uid}`)
    console.log('FIREBASE PROJECT:', auth.app.options.projectId)
    console.groupEnd()
  }, [user?.uid])

  if (!show) return null

  const row = (label, value, color) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', padding: '0.2rem 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
      <span style={{ fontSize: '0.65rem', color: '#888', fontFamily: 'monospace', flexShrink: 0 }}>{label}</span>
      <span style={{ fontSize: '0.65rem', color: color || '#00aaff', fontFamily: 'monospace', textAlign: 'right', wordBreak: 'break-all' }}>{value}</span>
    </div>
  )

  const statusColor = s => {
    if (!s) return '#888'
    if (s.includes('✓') || s.includes('CONNECTED') || s.includes('FOUND')) return '#00ff88'
    if (s.includes('ERROR') || s.includes('DENIED') || s.includes('NOT CREATED')) return '#ff3366'
    if (s.includes('CHECKING') || s.includes('INITIALIZING')) return '#ffaa00'
    return '#00aaff'
  }

  return (
    <div style={{
      position: 'fixed', bottom: 80, right: 8, zIndex: 9999,
      background: 'rgba(0,0,0,0.92)', border: '1px solid #0044cc',
      borderRadius: 8, padding: minimized ? '0.4rem 0.6rem' : '0.6rem 0.75rem',
      width: minimized ? 'auto' : 220, fontSize: '0.65rem',
      boxShadow: '0 4px 20px rgba(0,100,255,0.3)', fontFamily: 'monospace',
      backdropFilter: 'blur(8px)'
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: minimized ? 0 : '0.4rem' }}>
        <span style={{ color: '#00aaff', fontWeight: 700, fontSize: '0.6rem', letterSpacing: '0.1em' }}>SNX DIAG</span>
        <button onClick={() => setMinimized(m => !m)} style={{ background: 'none', border: 'none', color: '#666', cursor: 'pointer', fontSize: '0.65rem', padding: '0 0.25rem' }}>
          {minimized ? '▲' : '▼'}
        </button>
      </div>

      {!minimized && (
        <>
          {row('FIREBASE', auth.app.options.projectId, '#888')}
          {row('FIRESTORE', firestoreStatus, statusColor(firestoreStatus))}
          {row('AUTH', loading ? 'INITIALIZING' : user ? 'LOGGED IN' : 'LOGGED OUT', statusColor(loading ? 'INITIALIZING' : user ? 'OK ✓' : 'OUT'))}
          {row('UID', user?.uid || 'NONE', user ? '#00ff88' : '#ff3366')}
          {row('PROFILE ctx', profile ? 'LOADED ✓' : profileError ? profileError.toUpperCase() : loading ? 'PENDING' : 'NULL', statusColor(profile ? 'FOUND ✓' : profileError ? 'ERROR' : 'NULL'))}
          {row('PROFILE DB', profileStatus, statusColor(profileStatus))}
          {row('LOADING', String(loading), loading ? '#ffaa00' : '#00ff88')}
          {row('PROF ERROR', profileError || 'none', profileError ? '#ff3366' : '#888')}
        </>
      )}
    </div>
  )
}
