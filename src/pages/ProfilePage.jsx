import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  doc, getDoc, onSnapshot, collection, query,
  where, orderBy, limit, getDocs, updateDoc
} from 'firebase/firestore'
import { ref as storageRef, deleteObject } from 'firebase/storage'
import { db, storage } from '../firebase/config'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import AudioCard from '../components/audio/AudioCard'
import TopBar from '../components/layout/TopBar'
import { Camera, Edit2, LogOut, Trash2, ChevronLeft } from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'
import EditProfileModal from '../components/profile/EditProfileModal'

export default function ProfilePage() {
  const { uid } = useParams()
  const navigate = useNavigate()
  const { user, profile: myProfile, signOut, refreshProfile } = useAuth()
  const toast = useToast()

  const [profile, setProfile] = useState(null)
  const [posts, setPosts] = useState([])
  const [loading, setLoading] = useState(true)
  const [showEdit, setShowEdit] = useState(false)

  const isOwn = user?.uid === uid

  useEffect(() => {
    if (!uid) { navigate('/'); return }
    const unsub = onSnapshot(doc(db, 'users', uid), snap => {
      if (snap.exists()) setProfile(snap.data())
      else setProfile(null)
      setLoading(false)
    })
    return unsub
  }, [uid])

  useEffect(() => {
    if (!uid) return
    getDocs(query(
      collection(db, 'audioPosts'),
      where('uid', '==', uid),
      where('hidden', '==', false),
      orderBy('createdAt', 'desc'),
      limit(20)
    )).then(snap => {
      setPosts(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    }).catch(() => {})
  }, [uid])

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh' }}>
        <div className="spinner" />
      </div>
    )
  }

  if (!profile) {
    return (
      <div style={{ textAlign: 'center', padding: '3rem 1rem' }}>
        <div style={{ fontSize: '3rem', marginBottom: '0.75rem' }}>👤</div>
        <h2 style={{ fontFamily: 'var(--font-brand)', marginBottom: '0.5rem' }}>User not found</h2>
        <button className="btn btn-ghost" onClick={() => navigate('/')}>← Back home</button>
      </div>
    )
  }

  return (
    <div className="page-enter">
      <TopBar />
      <div className="container" style={{ paddingTop: '1.5rem' }}>

        {/* Back for non-own profiles */}
        {!isOwn && (
          <button className="btn btn-ghost" style={{ marginBottom: '1rem', padding: '0.4rem 0.75rem', fontSize: '0.82rem' }} onClick={() => navigate(-1)}>
            <ChevronLeft size={16} /> Back
          </button>
        )}

        {/* Profile header */}
        <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
          <div style={{ position: 'relative', display: 'inline-block', marginBottom: '0.75rem' }}>
            <img
              src={profile.photoURL || `https://ui-avatars.com/api/?name=${encodeURIComponent(profile.displayName||'U')}&background=1a1a2e&color=00aaff&bold=true&size=96`}
              className="avatar avatar-xl"
              alt={profile.displayName}
              style={{ border: '3px solid var(--neon-blue)', boxShadow: '0 0 20px rgba(0,170,255,0.3)' }}
            />
          </div>

          <h1 style={{ fontFamily: 'var(--font-ui)', fontSize: '1.2rem', fontWeight: 700, marginBottom: '0.25rem' }}>
            {profile.displayName}
          </h1>

          {profile.bio && (
            <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: '0.75rem', maxWidth: 280, margin: '0 auto 0.75rem' }}>
              {profile.bio}
            </p>
          )}

          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
            Joined {profile.joinedAt?.toDate ? formatDistanceToNow(profile.joinedAt.toDate(), { addSuffix: true }) : ''}
          </div>

          {/* Stats */}
          <div style={{ display: 'flex', justifyContent: 'center', gap: '2rem', marginBottom: '1.25rem' }}>
            {[
              { value: profile.audioCount || 0, label: 'Sounds' },
              { value: profile.likesReceived || 0, label: 'Likes' },
            ].map(({ value, label }) => (
              <div key={label} style={{ textAlign: 'center' }}>
                <div style={{ fontFamily: 'var(--font-brand)', fontSize: '1.3rem', fontWeight: 900, color: 'var(--neon-blue)', textShadow: '0 0 10px rgba(0,170,255,0.3)' }}>{value}</div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontFamily: 'var(--font-ui)', fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase' }}>{label}</div>
              </div>
            ))}
          </div>

          {/* Actions */}
          {isOwn && (
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center' }}>
              <button className="btn btn-ghost" style={{ fontSize: '0.85rem' }} onClick={() => setShowEdit(true)}>
                <Edit2 size={15} /> Edit Profile
              </button>
              <button
                className="btn btn-ghost"
                style={{ fontSize: '0.85rem', color: 'var(--danger)', borderColor: 'var(--danger-dim)' }}
                onClick={async () => { await signOut(); navigate('/') }}
              >
                <LogOut size={15} /> Sign Out
              </button>
            </div>
          )}
        </div>

        <div className="neon-divider" />

        {/* Uploads */}
        <div style={{ paddingTop: '1rem' }}>
          <div className="section-header">
            <span className="section-title">🎧 <span>{isOwn ? 'Your' : ''} Sounds</span></span>
          </div>

          {posts.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
              {isOwn ? 'You haven\'t uploaded any sounds yet.' : 'No public sounds from this user yet.'}
            </div>
          ) : (
            posts.map(p => <AudioCard key={p.id} post={p} queue={posts} />)
          )}
        </div>
      </div>

      {showEdit && (
        <EditProfileModal
          profile={isOwn ? myProfile : profile}
          onClose={() => { setShowEdit(false); refreshProfile() }}
        />
      )}
    </div>
  )
}
