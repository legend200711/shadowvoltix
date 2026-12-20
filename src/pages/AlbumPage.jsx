import { useEffect, useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { ChevronLeft, Play, Shuffle, Share2, Disc3 } from 'lucide-react'
import TopBar from '../components/layout/TopBar'
import TrackRow from '../components/audio/TrackRow'
import CoverArt from '../components/ui/CoverArt'
import ArtistLink from '../components/ui/ArtistLink'
import { usePlayer } from '../contexts/PlayerContext'
import { useToast } from '../contexts/ToastContext'
import { fetchAlbumTracks } from '../utils/catalog'
import { postToTrack, shareLink, artistPath } from '../utils/tracks'
import { formatDuration } from '../utils/audioFiles'
import { useCatalogRefresh } from '../utils/catalogEvents'

export default function AlbumPage() {
  const { albumId } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { playTrack, shuffle, toggleShuffle } = usePlayer()
  const [tracks, setTracks] = useState(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let alive = true
    setTracks(null)
    setError(false)
    fetchAlbumTracks(albumId)
      .then(t => { if (alive) setTracks(t) })
      .catch(() => { if (alive) setError(true) })
    return () => { alive = false }
  }, [albumId])

  // Songs uploaded/deleted → refresh quietly (no spinner)
  useCatalogRefresh(() => {
    fetchAlbumTracks(albumId).then(setTracks).catch(() => {})
  })

  if (error) return <PageMessage icon="📡" title="Couldn't load album" text="Check your connection and try again." onBack={() => navigate(-1)} />
  if (!tracks) return <div className="page-loading"><div className="spinner" /></div>
  if (!tracks.length) return <PageMessage icon="💿" title="Album not found" text="This album may have been removed." onBack={() => navigate('/')} />

  const first = tracks[0]
  const albumName = first.albumName || 'Untitled album'
  const artist = first.albumArtist || first.artistName || first.creatorName
  const cover = tracks.find(t => t.coverURL)?.coverURL
  const total = tracks.reduce((s, t) => s + (t.duration || 0), 0)
  const release = first.releaseDate

  function playAll(shuffled) {
    if (shuffled !== shuffle) toggleShuffle()
    const list = tracks.map(postToTrack)
    const start = shuffled ? list[Math.floor(Math.random() * list.length)] : list[0]
    playTrack(start, list)
  }

  return (
    <div className="page-enter">
      <TopBar />
      <div className="container" style={{ paddingTop: '1rem' }}>
        <button className="btn btn-ghost sm" style={{ marginBottom: '1rem' }} onClick={() => navigate(-1)}><ChevronLeft size={16} /> Back</button>

        <div className="collection-header">
          <CoverArt src={cover} alt={albumName} size={160} rounded={12} priority className="collection-header__art" />
          <div className="collection-header__info">
            <span className="eyebrow"><Disc3 size={12} /> Album</span>
            <h1 className="collection-title">{albumName}</h1>
            <div style={{ fontSize: '0.95rem', fontWeight: 600 }}>
              <ArtistLink name={artist} to={artist ? artistPath(artist) : null} style={{ color: 'var(--neon-blue)' }} />
            </div>
            <div className="text-muted" style={{ fontSize: '0.78rem', marginTop: '0.25rem' }}>
              {release ? `Released ${release} · ` : ''}{tracks.length} song{tracks.length === 1 ? '' : 's'}{total ? ` · ${formatDuration(total)}` : ''}
            </div>
            <div className="text-muted" style={{ fontSize: '0.72rem', marginTop: '0.15rem' }}>
              Uploaded by <Link to={`/profile/${first.uid}`}>{first.creatorName}</Link>
            </div>
          </div>
        </div>

        <div className="collection-actions">
          <button className="btn btn-primary" onClick={() => playAll(false)}><Play size={16} /> Play</button>
          <button className="btn btn-ghost" onClick={() => playAll(true)}><Shuffle size={16} /> Shuffle</button>
          <button className="btn btn-ghost" onClick={() => shareLink({ title: `${albumName} — ${artist}`, path: `/album/${encodeURIComponent(albumId)}` }, toast)}><Share2 size={16} /> Share</button>
        </div>

        {first.albumDescription && (
          <p className="text-muted" style={{ fontSize: '0.85rem', margin: '0 0 1rem', whiteSpace: 'pre-line' }}>{first.albumDescription}</p>
        )}

        <div className="track-list">
          {tracks.map((t, i) => (
            <TrackRow key={t.id} post={t} queue={tracks} number={t.trackNumber || i + 1} showArt={false} />
          ))}
        </div>
      </div>
    </div>
  )
}

export function PageMessage({ icon, title, text, onBack }) {
  return (
    <div style={{ textAlign: 'center', padding: '3rem 1rem' }}>
      <div style={{ fontSize: '3rem', marginBottom: '0.75rem' }}>{icon}</div>
      <h2 style={{ fontFamily: 'var(--font-brand)', marginBottom: '0.5rem' }}>{title}</h2>
      <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem' }}>{text}</p>
      {onBack && <button className="btn btn-ghost" onClick={onBack}>← Back</button>}
    </div>
  )
}
