import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ListMusic, Plus, Lock, Globe, Settings, LogIn } from 'lucide-react'
import TopBar from '../components/layout/TopBar'
import AuthModal from '../components/auth/AuthModal'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { usePlayer } from '../contexts/PlayerContext'
import { getPlaylists, createPlaylist } from '../utils/playlists'

// "Your Library": saved playlists (needs an account) + quick links that work
// for everyone (queue, settings).
export default function LibraryPage() {
  const { user } = useAuth()
  const toast = useToast()
  const { queue, track } = usePlayer()
  const [playlists, setPlaylists] = useState(null)
  const [name, setName] = useState('')
  const [isPublic, setIsPublic] = useState(true)
  const [busy, setBusy] = useState(false)
  const [showAuth, setShowAuth] = useState(false)

  useEffect(() => {
    if (!user) { setPlaylists(null); return }
    getPlaylists(user.uid).then(r => setPlaylists(r.playlists)).catch(() => setPlaylists([]))
  }, [user])

  async function handleCreate(e) {
    e.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true)
    try {
      setPlaylists(await createPlaylist(user.uid, { name, isPublic }))
      setName('')
      toast.success('Playlist created')
    } catch (err) {
      toast.error(err.message || 'Could not create playlist.')
    } finally { setBusy(false) }
  }

  return (
    <div className="page-enter">
      <TopBar />
      <div className="container" style={{ paddingTop: '1rem' }}>
        <div className="section-header" style={{ marginBottom: '1rem' }}>
          <span className="section-title"><ListMusic size={16} /> <span>Your Library</span></span>
          <Link to="/settings" className="btn btn-ghost sm"><Settings size={14} /> Settings</Link>
        </div>

        {track && (
          <p className="text-muted" style={{ fontSize: '0.8rem', marginBottom: '1rem' }}>
            Now playing: <strong style={{ color: 'var(--text-primary)' }}>{track.title}</strong> · {queue.length} in queue (open it from the mini-player)
          </p>
        )}

        {!user ? (
          <div className="empty-card">
            <ListMusic size={36} style={{ opacity: 0.4, marginBottom: '0.5rem' }} />
            <p style={{ marginBottom: '0.25rem' }}>Listening is free — no account needed.</p>
            <p className="text-muted" style={{ fontSize: '0.82rem', marginBottom: '1rem' }}>Create a free account to save your own playlists.</p>
            <button className="btn btn-primary" onClick={() => setShowAuth(true)}><LogIn size={15} /> Sign in or sign up</button>
          </div>
        ) : (
          <>
            <form onSubmit={handleCreate} className="card" style={{ padding: '0.875rem', marginBottom: '1rem' }}>
              <label className="form-label" htmlFor="new-pl">New playlist</label>
              <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.35rem' }}>
                <input id="new-pl" type="text" value={name} onChange={e => setName(e.target.value)} placeholder="Playlist name" maxLength={60} />
                <button className="btn btn-primary" type="submit" disabled={busy || !name.trim()}><Plus size={16} /> Create</button>
              </div>
              <label className="checkbox-row" style={{ marginTop: '0.6rem' }}>
                <input type="checkbox" checked={isPublic} onChange={e => setIsPublic(e.target.checked)} />
                <span>Show on my public profile</span>
              </label>
            </form>

            {playlists === null ? (
              <div className="page-loading"><div className="spinner" /></div>
            ) : playlists.length === 0 ? (
              <p className="text-muted" style={{ textAlign: 'center', padding: '1.5rem', fontSize: '0.85rem' }}>
                No playlists yet. Use “Add to playlist” from any song’s ⋯ menu.
              </p>
            ) : (
              <div className="track-list">
                {playlists.map(pl => (
                  <Link key={pl.id} to={`/playlist/${user.uid}/${pl.id}`} className="list-button" style={{ textDecoration: 'none' }}>
                    <ListMusic size={18} style={{ color: 'var(--neon-blue)' }} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span className="truncate" style={{ display: 'block', fontWeight: 600, color: 'var(--text-primary)' }}>{pl.name}</span>
                      <span className="text-muted" style={{ fontSize: '0.72rem' }}>{pl.trackIds?.length || 0} songs</span>
                    </span>
                    {pl.isPublic ? <Globe size={14} className="text-muted" aria-label="Public" /> : <Lock size={14} className="text-muted" aria-label="Unlisted" />}
                  </Link>
                ))}
              </div>
            )}
          </>
        )}
      </div>
      {showAuth && <AuthModal onClose={() => setShowAuth(false)} />}
    </div>
  )
}
