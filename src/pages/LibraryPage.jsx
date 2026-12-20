import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ListMusic, Plus, Lock, Globe, Settings, LogIn } from 'lucide-react'
import TopBar from '../components/layout/TopBar'
import AuthModal from '../components/auth/AuthModal'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { usePlayer } from '../contexts/PlayerContext'
import { getPlaylists, createPlaylist, isUserPlaylist } from '../utils/playlists'
import { useFavorites } from '../contexts/FavoritesContext'
import { useRecentlyPlayed } from '../utils/recent'
import Shelf from '../components/music/Shelf'
import MusicTile from '../components/music/MusicTile'
import { IconLibrary, IconAlbums, IconArtists, IconPlaylists, IconFavorites } from '../components/theme/NavIcons'

// "Music Library": hub tiles (Albums, Artists, Playlists, Favorites), recently
// played (this device), and saved playlists (needs an account).
export default function LibraryPage({ focus }) {
  const { user } = useAuth()
  const toast = useToast()
  const { queue, track } = usePlayer()
  const [playlists, setPlaylists] = useState(null)
  const [name, setName] = useState('')
  const [isPublic, setIsPublic] = useState(true)
  const [busy, setBusy] = useState(false)
  const [showAuth, setShowAuth] = useState(false)
  const { favoriteIds } = useFavorites()
  const recent = useRecentlyPlayed()
  const playlistsRef = useRef(null)

  // /playlists opens the same page scrolled to the playlists section
  useEffect(() => {
    if (focus === 'playlists') playlistsRef.current?.scrollIntoView({ block: 'start' })
  }, [focus])

  useEffect(() => {
    if (!user) { setPlaylists(null); return }
    getPlaylists(user.uid).then(r => setPlaylists(r.playlists.filter(isUserPlaylist))).catch(() => setPlaylists([]))
  }, [user])

  async function handleCreate(e) {
    e.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true)
    try {
      setPlaylists((await createPlaylist(user.uid, { name, isPublic })).filter(isUserPlaylist))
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
        <header className="page-head page-head--row">
          <div>
            <h1 className="page-head__title"><IconLibrary size={22} /> Music Library</h1>
            <p className="page-head__sub">Your music, your way.</p>
          </div>
          <Link to="/settings" className="btn btn-ghost sm"><Settings size={14} /> Settings</Link>
        </header>

        <div className="hub-grid">
          <Link to="/albums" className="hub-tile"><IconAlbums size={26} /><span>Albums</span></Link>
          <Link to="/artists" className="hub-tile"><IconArtists size={26} /><span>Artists</span></Link>
          <Link to="/favorites" className="hub-tile"><IconFavorites size={26} /><span>Favorites</span><small>{favoriteIds.length || ''}</small></Link>
          <a href="#library-playlists" onClick={e => { e.preventDefault(); playlistsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }} className="hub-tile"><IconPlaylists size={26} /><span>Playlists</span></a>
        </div>

        {recent.length > 0 && (
          <Shelf title="Recently played" icon={<IconLibrary size={18} />}>
            {recent.slice(0, 12).map(t => <MusicTile key={t.id} item={t} queue={recent} size="sm" />)}
          </Shelf>
        )}

        <div ref={playlistsRef} id="library-playlists" className="shelf__head" style={{ marginTop: '0.5rem', scrollMarginTop: '80px' }}>
          <h2 className="shelf__title"><IconPlaylists size={18} /><span>Playlists</span></h2>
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
