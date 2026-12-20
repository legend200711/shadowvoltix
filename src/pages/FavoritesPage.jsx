import { useEffect, useState } from 'react'
import { Play, Shuffle, LogIn } from 'lucide-react'
import TopBar from '../components/layout/TopBar'
import TrackRow from '../components/audio/TrackRow'
import { IconFavorites } from '../components/theme/NavIcons'
import { useFavorites } from '../contexts/FavoritesContext'
import { useAuth } from '../contexts/AuthContext'
import { usePlayer } from '../contexts/PlayerContext'
import { fetchPostsByIds } from '../utils/catalog'
import { postToTrack } from '../utils/tracks'
import { openAuth } from '../components/layout/navItems'

export default function FavoritesPage() {
  const { user } = useAuth()
  const { favoriteIds, favoritesReady } = useFavorites()
  const { playTrack, shuffle, toggleShuffle } = usePlayer()
  const [tracks, setTracks] = useState(null)
  const key = favoriteIds.join(',')

  useEffect(() => {
    if (!favoritesReady) return
    let alive = true
    if (!favoriteIds.length) { setTracks([]); return }
    fetchPostsByIds(favoriteIds)
      .then(list => {
        if (!alive) return
        const byId = new Map(list.map(p => [p.id, p]))
        setTracks(favoriteIds.map(id => byId.get(id)).filter(Boolean))
      })
      .catch(() => { if (alive) setTracks([]) })
    return () => { alive = false }
  }, [key, favoritesReady]) // eslint-disable-line react-hooks/exhaustive-deps

  function playAll(shuffled) {
    if (!tracks?.length) return
    if (shuffled !== shuffle) toggleShuffle()
    const q = tracks.map(postToTrack)
    playTrack(shuffled ? q[Math.floor(Math.random() * q.length)] : q[0], q)
  }

  return (
    <div className="page-enter">
      <TopBar />
      <div className="container page-pad">
        <header className="page-head">
          <h1 className="page-head__title"><IconFavorites size={22} /> Favorites</h1>
          <p className="page-head__sub">
            {user ? 'Saved to your account.' : 'Saved on this device. Sign in to keep them on every device.'}
          </p>
        </header>
        {tracks?.length > 0 && (
          <div className="collection-actions" style={{ marginBottom: '1rem' }}>
            <button className="btn btn-primary" onClick={() => playAll(false)}><Play size={16} /> Play</button>
            <button className="btn btn-ghost" onClick={() => playAll(true)}><Shuffle size={16} /> Shuffle</button>
          </div>
        )}
        {tracks === null ? (
          <div className="page-loading"><div className="spinner" /></div>
        ) : tracks.length === 0 ? (
          <div className="empty-card">
            <IconFavorites size={34} />
            <p style={{ margin: '0.5rem 0 0.25rem' }}>No favorites yet.</p>
            <p className="text-muted" style={{ fontSize: '0.82rem' }}>Tap the ☆ on any song to save it here.</p>
            {!user && <button className="btn btn-ghost sm" style={{ marginTop: '0.75rem' }} onClick={openAuth}><LogIn size={14} /> Sign in to sync</button>}
          </div>
        ) : (
          <div className="track-list">
            {tracks.map((p, i) => <TrackRow key={p.id} post={p} queue={tracks} number={i + 1} showAlbum />)}
          </div>
        )}
      </div>
    </div>
  )
}
