import { useState, useEffect } from 'react'
import { collection, query, where, orderBy, limit, onSnapshot, doc, updateDoc } from 'firebase/firestore'
import { db } from '../firebase/config'
import { useAuth } from '../contexts/AuthContext'
import { useUI } from '../contexts/UIContext'
import { useNavigate } from 'react-router-dom'
import { Bell, Heart, MessageCircle, Flag, CheckCheck, LogIn, RotateCcw } from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'

export default function NotificationsPage() {
  const { user, loading: authLoading } = useAuth()
  const { openAuth } = useUI()
  const navigate = useNavigate()
  const [notifications, setNotifications] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const uid = user ? user.uid : null

  useEffect(() => {
    if (!uid) { setNotifications([]); setLoading(false); return undefined }
    setLoading(true)
    setError(false)
    const q = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    )
    const unsub = onSnapshot(q, snap => {
      setNotifications(snap.docs.map(d => ({ id: d.id, ...d.data() })))
      setLoading(false)
    }, err => {
      console.error('[Notifications] listener error:', err && err.code)
      setError(true)
      setLoading(false)
    })
    return unsub
  }, [uid, reloadKey])

  async function markAllRead() {
    const unread = notifications.filter(n => !n.read)
    await Promise.all(unread.map(n =>
      updateDoc(doc(db, 'notifications', n.id), { read: true }).catch(() => {})
    ))
  }

  const icons = {
    like: <Heart size={16} style={{ color: 'var(--danger)' }} />,
    comment: <MessageCircle size={16} style={{ color: 'var(--neon-blue)' }} />,
    reply: <MessageCircle size={16} style={{ color: 'var(--accent)' }} />,
    report: <Flag size={16} style={{ color: 'var(--warning)' }} />,
    moderation: <Flag size={16} style={{ color: 'var(--purple)' }} />,
  }

  return (
    <div className="page">
      <div>
        <div className="section-header" style={{ marginBottom: '1rem' }}>
          <span className="section-title">🔔 <span>Notifications</span></span>
          {notifications.some(n => !n.read) && (
            <button className="btn btn-ghost" style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem' }} onClick={markAllRead}>
              <CheckCheck size={14} /> Mark all read
            </button>
          )}
        </div>

        {!user && authLoading && <div style={{ display: 'flex', justifyContent: 'center', padding: '2rem' }}><div className="spinner" /></div>}

        {!user && !authLoading && (
          <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-secondary)' }}>
            <Bell size={40} style={{ opacity: 0.3, marginBottom: '0.75rem' }} />
            <p>Sign in to see your notifications.</p>
            <button type="button" className="btn btn-primary" style={{ marginTop: '1rem' }} onClick={() => openAuth('Sign in to see your notifications.')}>
              <LogIn size={15} /> Sign in
            </button>
          </div>
        )}

        {user && loading && <div style={{ display: 'flex', justifyContent: 'center', padding: '2rem' }}><div className="spinner" /></div>}

        {user && !loading && error && (
          <div className="notice notice--error">
            Could not load notifications. Check your connection.{' '}
            <button type="button" className="link-btn" onClick={() => setReloadKey(k => k + 1)}><RotateCcw size={13} /> Retry</button>
          </div>
        )}

        {user && !loading && !error && notifications.length === 0 && (
          <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-secondary)' }}>
            <Bell size={40} style={{ opacity: 0.3, marginBottom: '0.75rem' }} />
            <p>No notifications yet.</p>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '0.5rem' }}>
              Notifications will appear when someone likes or comments on your sounds.
            </p>
          </div>
        )}

        {notifications.map(n => (
          <div
            key={n.id}
            onClick={() => {
              if (n.audioId) navigate(`/play/${n.audioId}`)
              updateDoc(doc(db, 'notifications', n.id), { read: true }).catch(() => {})
            }}
            style={{
              display: 'flex', alignItems: 'flex-start', gap: '0.75rem',
              padding: '0.875rem', borderRadius: 'var(--radius-md)', marginBottom: '0.5rem',
              background: n.read ? 'var(--bg-card)' : 'rgba(0,150,255,0.05)',
              border: `1px solid ${n.read ? 'var(--border)' : 'rgba(0,150,255,0.2)'}`,
              cursor: n.audioId ? 'pointer' : 'default',
              transition: 'var(--transition)'
            }}
          >
            <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'var(--bg-surface)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              {icons[n.type] || <Bell size={16} />}
            </div>
            <div style={{ flex: 1 }}>
              <p style={{ fontSize: '0.875rem', marginBottom: '0.2rem' }}>
                <strong>{n.fromName}</strong> {n.message}
              </p>
              {n.audioTitle && (
                <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>on "{n.audioTitle}"</p>
              )}
              <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                {n.createdAt?.toDate ? formatDistanceToNow(n.createdAt.toDate(), { addSuffix: true }) : ''}
              </p>
            </div>
            {!n.read && (
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--neon-blue)', flexShrink: 0, marginTop: 6 }} />
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
