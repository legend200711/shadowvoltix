import { useState, useEffect, useMemo } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase/config'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import AudioCard from '../components/audio/AudioCard'
import TopBar from '../components/layout/TopBar'
import { Edit2, LogOut, ChevronLeft, Flag, Share2, Disc3, ListMusic, Mic2 } from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'
import EditProfileModal from '../components/profile/EditProfileModal'
import ReportModal from '../components/ui/ReportModal'
import Avatar from '../components/ui/Avatar'
import CoverArt from '../components/ui/CoverArt'
import { useCatalogRefresh } from '../utils/catalogEvents'
import { fetchUserTracks } from '../utils/catalog'
import { groupAlbums, albumPath, artistPath, shareLink } from '../utils/tracks'

export default function ProfilePage() {
  const { uid } = useParams()
  const navigate = useNavigate()
  const { user, profile: myProfile, profileError, signOut, refreshProfile } = useAuth()
  const toast = useToast()

  const [profile, setProfile] = useState(null)
  const [profileLoadError, setProfileLoadError] = useState(null) // 'permission' | 'notfound' | null
  const [posts, setPosts] = useState([])
  const [refreshKey, setRefreshKey] = useState(0)
  const [loading, setLoading] = useState(true)
  const [showEdit, setShowEdit] = useState(false)
  const [showReport, setShowReport] = useState(false)

  const isOwn = user?.uid === uid

  useEffect(() => {
    if (!uid) { navigate('/'); return }
    setProfileLoadError(null)

    const unsub = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data())
          setProfileLoadError(null)
        } else {
          // If this is the logged-in user's own profile and it doesn't exist yet,
          // it means AuthContext is still creating it — don't flash "not found".
          if (isOwn && user) {
            // Wait — AuthContext will create it and profileError will update
            setProfile(null)
          } else {
            setProfileLoadError('notfound')
            setProfile(null)
          }
        }
        setLoading(false)
      },
      (err) => {
        console.error('[ProfilePage] snapshot error:', err)
        setProfileLoadError(err.code === 'permission-denied' ? 'permission' : 'network')
        setLoading(false)
      }
    )
    return unsub
  }, [uid, isOwn, user?.uid])

  useEffect(() => {
    if (!uid) return
    // Same query/index as before, larger page so albums can be grouped
    fetchUserTracks(uid, 100).then(setPosts).catch(() => {})
  }, [uid, refreshKey])

  // Songs uploaded/deleted → refresh this profile's track list
  useCatalogRefresh(() => setRefreshKey(k => k + 1))

  const albums = useMemo(() => groupAlbums(posts), [posts])
  const singles = useMemo(() => posts.filter(p => !p.albumId), [posts])

  // While own profile is being created by AuthContext, keep showing spinner
  const ownProfilePending = isOwn && user && !profile && !profileLoadError && !profileError

  if (loading || ownProfilePending) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh' }}>
        <div className="spinner" />
      </div>
    )
  }

  // Real permission error (Firestore rules blocked the read)
  if (profileLoadError === 'permission' || profileError === 'permission') {
    return (
      <div style={{ textAlign: 'center', padding: '3rem 1rem' }}>
        <div style={{ fontSize: '3rem', marginBottom: '0.75rem' }}>🔒</div>
        <h2 style={{ fontFamily: 'var(--font-brand)', marginBottom: '0.5rem' }}>Access Denied</h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem', fontSize: '0.875rem' }}>
          Profile access denied. Check your Firebase permissions.
        </p>
        <button className="btn btn-ghost" onClick={() => navigate('/')}>← Back home</button>
      </div>
    )
  }

  // Network / unknown error — show retry
  if ((profileLoadError === 'network' || profileError === 'network') && !profile) {
    return (
      <div style={{ textAlign: 'center', padding: '3rem 1rem' }}>
        <div style={{ fontSize: '3rem', marginBottom: '0.75rem' }}>📡</div>
        <h2 style={{ fontFamily: 'var(--font-brand)', marginBottom: '0.5rem' }}>Connection Problem</h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem', fontSize: '0.875rem' }}>
          Could not load profile. Check your connection and try again.
        </p>
        <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
          <button className="btn btn-primary" onClick={() => { setLoading(true); refreshProfile() }}>Retry</button>
          <button className="btn btn-ghost" onClick={() => navigate('/')}>← Back home</button>
        </div>
      </div>
    )
  }

  // Profile genuinely not found (someone else's profile, or bad URL)
  if (!profile) {
    return (
      <div style={{ textAlign: 'center', padding: '3rem 1rem' }}>
        <div style={{ fontSize: '3rem', marginBottom: '0.75rem' }}>👤</div>
        <h2 style={{ fontFamily: 'var(--font-brand)', marginBottom: '0.5rem' }}>User not found</h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem', fontSize: '0.875rem' }}>
          This profile does not exist or has been removed.
        </p>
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
            <Avatar
              src={profile.photoURL}
              name={profile.artistName || profile.displayName}
              size={96}
              style={{ border: '3px solid var(--neon-blue)', boxShadow: '0 0 20px rgba(0,170,255,0.3)' }}
            />
          </div>

          <h1 style={{ fontFamily: 'var(--font-ui)', fontSize: '1.2rem', fontWeight: 700, marginBottom: '0.25rem' }}>
            {profile.displayName}
          </h1>

          {profile.artistName && (
            <Link to={artistPath(profile.artistName)} className="album-chip" style={{ marginBottom: '0.6rem' }}>
              <Mic2 size={12} /> Artist: {profile.artistName}
            </Link>
          )}

          {profile.bio && (
            <p className="artist-bio" style={{ marginTop: 0 }}>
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
              ...(albums.length ? [{ value: albums.length, label: 'Albums' }] : []),
              { value: profile.likesReceived || 0, label: 'Likes' },
            ].map(({ value, label }) => (
              <div key={label} style={{ textAlign: 'center' }}>
                <div style={{ fontFamily: 'var(--font-brand)', fontSize: '1.3rem', fontWeight: 900, color: 'var(--neon-blue)', textShadow: '0 0 10px rgba(0,170,255,0.3)' }}>{value}</div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontFamily: 'var(--font-ui)', fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase' }}>{label}</div>
              </div>
            ))}
          </div>

          {/* Actions */}
          <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              className="btn btn-ghost"
              style={{ fontSize: '0.85rem' }}
              onClick={() => shareLink({ title: `${profile.artistName || profile.displayName} on ShadowVoltix`, path: profile.artistName ? artistPath(profile.artistName) : `/profile/${uid}` }, toast)}
            >
              <Share2 size={15} /> Share
            </button>
            {isOwn ? (
              <>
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
              </>
            ) : user ? (
              <button
                className="btn btn-ghost"
                style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}
                onClick={() => setShowReport(true)}
              >
                <Flag size={13} /> Report User
              </button>
            ) : null}
          </div>
        </div>

        <div className="neon-divider" />

        {/* Albums */}
        {albums.length > 0 && (
          <div style={{ paddingTop: '1rem' }}>
            <div className="section-header">
              <span className="section-title"><Disc3 size={16} /> <span>Albums</span></span>
            </div>
            <div className="album-grid">
              {albums.map(a => (
                <Link key={a.albumId} to={albumPath(a.albumId)} className="album-tile">
                  <div className="square"><CoverArt src={a.coverURL} alt={a.albumName} rounded={10} /></div>
                  <div className="album-tile__title truncate">{a.albumName}</div>
                  <div className="album-tile__meta truncate">{a.artist}{a.releaseDate ? ` · ${a.releaseDate.slice(0, 4)}` : ''}</div>
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Uploads (singles + legacy sounds) */}
        <div style={{ paddingTop: '1rem' }}>
          <div className="section-header">
            <span className="section-title">🎧 <span>{isOwn ? 'Your' : ''} {albums.length ? 'Songs & sounds' : 'Sounds'}</span></span>
          </div>

          {posts.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
              {isOwn ? 'You haven\'t uploaded any sounds yet.' : 'No public sounds from this user yet.'}
            </div>
          ) : singles.length === 0 ? (
            <p className="text-muted" style={{ fontSize: '0.82rem', padding: '0.5rem 0' }}>All songs are in albums above.</p>
          ) : (
            singles.map(p => <AudioCard key={p.id} post={p} queue={singles} />)
          )}
        </div>

        {/* Public playlists */}
        {Array.isArray(profile.playlists) && profile.playlists.some(pl => pl.isPublic) && (
          <div style={{ paddingTop: '1rem' }}>
            <div className="section-header">
              <span className="section-title"><ListMusic size={16} /> <span>Playlists</span></span>
            </div>
            <div className="track-list">
              {profile.playlists.filter(pl => pl.isPublic).map(pl => (
                <Link key={pl.id} to={`/playlist/${uid}/${pl.id}`} className="list-button" style={{ textDecoration: 'none' }}>
                  <ListMusic size={18} style={{ color: 'var(--neon-blue)' }} />
                  <span className="truncate" style={{ flex: 1, color: 'var(--text-primary)' }}>{pl.name}</span>
                  <span className="text-muted" style={{ fontSize: '0.72rem' }}>{pl.trackIds?.length || 0} songs</span>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>

      {showEdit && (
        <EditProfileModal
          profile={isOwn ? myProfile : profile}
          onClose={() => { setShowEdit(false); refreshProfile() }}
        />
      )}
      {showReport && (
        <ReportModal
          target={{ type: 'user', id: uid, contentId: uid, reportedUid: uid }}
          onClose={() => setShowReport(false)}
        />
      )}
    </div>
  )
}
