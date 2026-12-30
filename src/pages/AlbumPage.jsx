import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Play, Pause, Shuffle, Share2, ListPlus, Pencil, ChevronLeft, Disc3, RotateCcw, EyeOff } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { useUI } from '../contexts/UIContext'
import { usePlayerActions, useNowPlaying } from '../contexts/PlayerContext'
import { fetchAlbumTracks, fetchCreatorPosts, invalidateCatalog } from '../services/catalog'
import { groupAlbums, formatReleaseDate } from '../utils/tracks'
import { formatDuration } from '../utils/media'
import { shareUrls, shareWithToast } from '../utils/share'
import { shuffleArray } from '../utils/queue'
import Artwork from '../components/common/Artwork'
import ArtistLink from '../components/common/ArtistLink'
import TrackRow from '../components/audio/TrackRow'
import AlbumCard from '../components/cards/AlbumCard'

const AlbumEditModal = lazy(() => import('../components/albums/AlbumEditModal'))

function totalLength(seconds) {
  const s = Math.round(Number(seconds) || 0)
  if (!s) return ''
  const h = Math.floor(s / 3600)
  const m = Math.round((s % 3600) / 60)
  return h ? `${h} hr ${m} min` : `${Math.max(1, m)} min`
}

export default function AlbumPage() {
  const { albumId } = useParams()
  const navigate = useNavigate()
  const { user, isOwner } = useAuth()
  const toast = useToast()
  const { openAuth, openAddToPlaylist } = useUI()
  const { playTrack, togglePlay } = usePlayerActions()
  const { trackId, playing } = useNowPlaying()

  const [tracks, setTracks] = useState([])
  const [state, setState] = useState('loading') // loading | ready | missing | error
  const [more, setMore] = useState([])
  const [editing, setEditing] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  const viewerUid = user ? user.uid : null
  useEffect(() => {
    let cancelled = false
    setState('loading')
    fetchAlbumTracks(albumId, { ownerUid: viewerUid })
      .then(list => {
        if (cancelled) return
        const visible = list.filter(t => t.hidden !== true || (viewerUid && t.uid === viewerUid) || isOwner)
        setTracks(visible)
        setState(visible.length ? 'ready' : 'missing')
      })
      .catch(() => { if (!cancelled) setState('error') })
    return () => { cancelled = true }
  }, [albumId, viewerUid, isOwner, reloadKey])

  const album = useMemo(() => (tracks.length ? groupAlbums(tracks)[0] : null), [tracks])
  const ownerUid = album ? album.uid : null
  const playable = useMemo(() => tracks.filter(t => t.hidden !== true), [tracks])
  const isMine = !!viewerUid && ownerUid === viewerUid
  const isCurrent = !!trackId && playable.some(t => t.id === trackId)

  // More from the same artist (other albums).
  useEffect(() => {
    if (!ownerUid) { setMore([]); return undefined }
    let cancelled = false
    fetchCreatorPosts(ownerUid, { size: 100 })
      .then(posts => { if (!cancelled) setMore(groupAlbums(posts).filter(a => a.albumId !== albumId).slice(0, 8)) })
      .catch(() => { if (!cancelled) setMore([]) })
    return () => { cancelled = true }
  }, [ownerUid, albumId])

  const play = useCallback(shuffle => {
    if (!playable.length) return
    if (!shuffle && isCurrent) { togglePlay(); return }
    const list = shuffle ? shuffleArray(playable) : playable
    playTrack(list[0], list)
  }, [playable, isCurrent, togglePlay, playTrack])

  const reload = () => { invalidateCatalog(`album:${albumId}`); setReloadKey(k => k + 1) }

  if (state === 'loading') return <div className="page-center"><div className="spinner" aria-label="Loading album" /></div>

  if (state === 'error') {
    return (
      <div className="page">
        <div className="empty-state">
          <h1 className="empty-state__title">Connection problem</h1>
          <p className="text-muted">Could not load this album. Check your connection and try again.</p>
          <div className="empty-state__actions">
            <button type="button" className="btn btn-primary" onClick={reload}><RotateCcw size={15} /> Retry</button>
            <Link to="/" className="btn btn-ghost">Back home</Link>
          </div>
        </div>
      </div>
    )
  }

  if (state === 'missing' || !album) {
    return (
      <div className="page">
        <div className="empty-state">
          <Disc3 size={36} className="text-muted" aria-hidden="true" />
          <h1 className="empty-state__title">Album not found</h1>
          <p className="text-muted">This album doesn’t exist or has been removed.</p>
          <Link to="/discover" className="btn btn-ghost">Discover music</Link>
        </div>
      </div>
    )
  }

  const genre = (tracks.find(t => t.genre) || {}).genre
  const release = formatReleaseDate(album.releaseDate)
  const hiddenCount = tracks.length - playable.length

  return (
    <div className="page album-page">
      <button type="button" className="back-btn" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}>
        <ChevronLeft size={16} /> Back
      </button>

      <header className="album-hero">
        <Artwork src={album.coverURL} alt={`${album.albumName} artwork`} className="album-hero__art" priority icon={Disc3} />
        <div className="album-hero__info">
          <p className="artist-hero__kicker">Album</p>
          <h1 className="album-hero__title">{album.albumName}</h1>
          <p className="album-hero__artist"><ArtistLink uid={album.uid} name={album.artistName} /></p>
          <p className="album-hero__meta">
            {[release, genre, `${playable.length} song${playable.length === 1 ? '' : 's'}`, totalLength(album.duration)].filter(Boolean).join(' · ')}
          </p>
          <div className="artist-hero__actions">
            <button type="button" className="btn btn-primary" onClick={() => play(false)} disabled={!playable.length}>
              {isCurrent && playing ? <><Pause size={16} /> Pause</> : <><Play size={16} /> Play</>}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => play(true)} disabled={playable.length < 2}><Shuffle size={16} /> Shuffle</button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => (user ? openAddToPlaylist(playable) : openAuth('Sign in to save songs to your playlists.'))}
              disabled={!playable.length}
            >
              <ListPlus size={16} /> Save
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => shareWithToast(toast, { title: album.albumName, text: `${album.albumName} — ${album.artistName}`, url: shareUrls.album(albumId) })}
            >
              <Share2 size={16} /> Share
            </button>
            {isMine && (
              <button type="button" className="btn btn-ghost" onClick={() => setEditing(true)}><Pencil size={15} /> Edit album</button>
            )}
          </div>
        </div>
      </header>

      {hiddenCount > 0 && (
        <p className="notice notice--warning"><EyeOff size={14} aria-hidden="true" /> {hiddenCount} track{hiddenCount === 1 ? ' is' : 's are'} hidden by moderators and only visible to {isMine ? 'you' : 'the uploader'} and admins.</p>
      )}

      <section className="section">
        <div className="track-list track-list--numbered">
          {tracks.map((t, i) => (
            <TrackRow
              key={t.id}
              track={t}
              list={playable}
              index={t.trackNumber || i + 1}
              showArt={false}
              onDeleted={reload}
              onUpdated={reload}
            />
          ))}
        </div>
        <p className="album-page__total text-muted">{formatDuration(album.duration) ? `Total length ${formatDuration(album.duration)}` : ''}</p>
      </section>

      {more.length > 0 && (
        <section className="section">
          <div className="section-header">
            <h2 className="section-title">More by {album.artistName}</h2>
            <Link to={`/artist/${album.uid}`} className="link-btn">Artist page</Link>
          </div>
          <div className="card-grid">
            {more.map(a => <AlbumCard key={a.albumId} album={a} showArtist={false} />)}
          </div>
        </section>
      )}

      {editing && (
        <Suspense fallback={null}>
          <AlbumEditModal album={album} tracks={tracks} onClose={() => setEditing(false)} onSaved={reload} />
        </Suspense>
      )}
    </div>
  )
}
