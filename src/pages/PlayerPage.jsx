import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom'
import { doc, updateDoc, increment, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase/config'
import { usePlayerActions, usePlayerState } from '../contexts/PlayerContext'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { useUI } from '../contexts/UIContext'
import { useSettings } from '../contexts/SettingsContext'
import CommentsSection from '../components/audio/CommentsSection'
import LikeButton from '../components/audio/LikeButton'
import TrackMenu from '../components/audio/TrackMenu'
import TrackRow from '../components/audio/TrackRow'
import SeekBar from '../components/audio/SeekBar'
import Artwork from '../components/common/Artwork'
import Avatar from '../components/common/Avatar'
import ArtistLink, { artistPath } from '../components/common/ArtistLink'
import { fetchAlbumTracks } from '../services/catalog'
import { getArtistName, formatReleaseDate, tsToDate } from '../utils/tracks'
import { formatDuration } from '../utils/media'
import { shareUrls, shareWithToast } from '../utils/share'
import {
  Play, Pause, SkipBack, SkipForward, Volume2, VolumeX, Share2, ChevronLeft,
  Shuffle, Repeat, Repeat1, ListMusic, ListPlus, Loader2, RotateCcw, Disc3, EyeOff, TriangleAlert,
} from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2]

// Deterministic decorative bars (no Math.random during render).
const WAVE = Array.from({ length: 24 }, (_, i) => 6 + Math.round(Math.abs(Math.sin(i * 0.8)) * 14 + ((i * 7) % 5) * 2))
const WaveformViz = memo(function WaveformViz({ playing }) {
  return (
    <div className={`waveform ${playing ? 'playing' : ''}`} aria-hidden="true">
      {WAVE.map((h, i) => <div key={i} className="wave-bar" style={{ height: h, animationDelay: `${(i % 4) * 0.1}s` }} />)}
    </div>
  )
})

export default function PlayerPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { user, isOwner, loading: authLoading } = useAuth()
  const toast = useToast()
  const { openAuth, openAddToPlaylist, openQueue } = useUI()
  const { liteMode, lowData } = useSettings()
  const {
    track, playing, buffering, error, shuffle, repeat, volume, muted, speed, volumeSupported, queue,
  } = usePlayerState()
  const {
    loadTrack, playTrack, togglePlay, next, prev, toggleShuffle, cycleRepeat,
    changeVolume, toggleMute, changeSpeed, retry,
  } = usePlayerActions()

  const [post, setPost] = useState(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [albumTracks, setAlbumTracks] = useState([])
  const [showSpeeds, setShowSpeeds] = useState(false)
  const playRegistered = useRef(false)
  const commentsRef = useRef(null)

  // Load post (realtime). Errors (deleted, hidden, offline) never leave a spinner.
  useEffect(() => {
    setLoading(true)
    setNotFound(false)
    setLoadError('')
    playRegistered.current = false
    const unsub = onSnapshot(doc(db, 'audioPosts', id), snap => {
      const data = snap.exists() ? { id: snap.id, ...snap.data() } : null
      const mine = data && user && data.uid === user.uid
      if (!data || (data.hidden && !mine && !isOwner)) {
        setNotFound(true)
        setPost(null)
      } else {
        setPost(data)
        setNotFound(false)
      }
      setLoading(false)
    }, err => {
      if (err && err.code === 'permission-denied') setNotFound(true)
      else setLoadError('Could not load this song. Check your connection and try again.')
      setLoading(false)
    })
    return unsub
  }, [id, user, isOwner])

  // Album context (for "more from this album" and as the play queue)
  const albumId = post ? post.albumId : null
  const postUid = post ? post.uid : null
  useEffect(() => {
    if (!albumId) { setAlbumTracks([]); return undefined }
    let cancelled = false
    const ownerUid = user && user.uid === postUid ? user.uid : null
    fetchAlbumTracks(albumId, { ownerUid })
      .then(list => { if (!cancelled) setAlbumTracks(list) })
      .catch(() => { if (!cancelled) setAlbumTracks([]) })
    return () => { cancelled = true }
  }, [albumId, postUid, user])

  // Have the song ready in the player when nothing else is loaded (never interrupts other music)
  const postId = post ? post.id : null
  useEffect(() => {
    if (post && !track) loadTrack(post, albumTracks.length ? albumTracks : [post])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postId])

  const isThisTrack = !!track && track.id === id

  // Play count: the existing rules only allow the uploader (or an admin) to
  // update a post, so other listeners' increments would be refused — skip them.
  useEffect(() => {
    if (!post || !isThisTrack || !playing || playRegistered.current) return
    playRegistered.current = true
    if (user && (user.uid === post.uid || isOwner)) {
      updateDoc(doc(db, 'audioPosts', id), { playCount: increment(1) }).catch(() => {})
    }
  }, [playing, isThisTrack, post, user, isOwner, id])

  // Scroll to comments when opened from a card's comment button
  useEffect(() => {
    if (post && location.hash === '#comments' && commentsRef.current) {
      try { commentsRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' }) } catch { commentsRef.current.scrollIntoView() }
    }
  }, [post, location.hash])

  const queueForPost = useMemo(() => (albumTracks.length ? albumTracks : (post ? [post] : [])), [albumTracks, post])

  function handleMainPlay() {
    if (isThisTrack) togglePlay()
    else if (post) playTrack(post, queueForPost)
  }

  function handleShare() {
    if (!post) return
    const artist = getArtistName(post)
    shareWithToast(toast, { title: post.title, text: artist ? `${post.title} — ${artist}` : post.title, url: shareUrls.track(post.id) })
  }

  // A hidden song is only readable by its owner: wait for sign-in to settle
  // before saying "not found".
  if (loading || (notFound && authLoading)) {
    return (
      <div className="page-center">
        <div className="spinner" />
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="empty-state">
        <TriangleAlert size={36} />
        <h2>Connection problem</h2>
        <p>{loadError}</p>
        <button className="btn btn-primary" onClick={() => window.location.reload()}><RotateCcw size={14} /> Retry</button>
      </div>
    )
  }

  if (notFound || !post) {
    return (
      <div className="empty-state">
        <div className="empty-state__emoji">🔇</div>
        <h2>Song not found</h2>
        <p>This audio may have been removed.</p>
        <button className="btn btn-ghost" onClick={() => navigate('/')}>← Back home</button>
      </div>
    )
  }

  const artist = getArtistName(post)
  const release = formatReleaseDate(post.releaseDate)
  const created = tsToDate(post.createdAt)
  const showPause = isThisTrack && (playing || buffering)
  const thisError = isThisTrack ? error : null
  const RepeatIcon = repeat === 'one' ? Repeat1 : Repeat
  const multiple = isThisTrack && queue.length > 1

  return (
    <div className="dj-player page-enter">
      <button className="btn btn-ghost back-btn" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}>
        <ChevronLeft size={16} /> Back
      </button>

      <div className="player-layout">
        <section className="player-main">
          <div className={`dj-player__artwork ${playing && isThisTrack && !liteMode ? 'playing' : ''}`}>
            {post.coverURL
              ? <Artwork src={post.coverURL} alt={post.title} priority rounded="none" className="dj-player__art-img" />
              : (
                <div className="dj-player__art-fallback">
                  <Disc3 size={60} />
                  {!liteMode && !lowData && <WaveformViz playing={playing && isThisTrack} />}
                </div>
              )}
          </div>

          {post.hidden && (
            <div className="notice notice--warning"><EyeOff size={14} /> This song is hidden by a moderator. Only you can see it.</div>
          )}

          <div className="player-titles">
            <h1 className="player-title">{post.title}</h1>
            <div className="player-artist">
              {artist && <ArtistLink uid={post.uid} name={artist} className="player-artist__name" />}
              {post.albumId && post.albumName && (
                <>
                  {artist && <span className="dot-sep" aria-hidden="true">·</span>}
                  <Link to={`/album/${post.albumId}`} className="album-link"><Disc3 size={12} /> {post.albumName}</Link>
                </>
              )}
            </div>
            <div className="player-meta">
              {release && <span>Released {release}</span>}
              {!release && created && <span>{formatDistanceToNow(created, { addSuffix: true })}</span>}
              {post.genre && <span className="badge badge-green">{post.genre}</span>}
              {post.category && <span className="badge badge-blue">{post.category}</span>}
            </div>
          </div>

          {/* Progress */}
          <div className="player-seek">
            {isThisTrack
              ? <SeekBar fallbackDuration={post.duration} />
              : (
                <div className="seekbar seekbar--static">
                  <div className="seekbar__rail"><div className="seekbar__track" /></div>
                  <div className="seekbar__times"><span>0:00</span><span>{formatDuration(post.duration) || '--:--'}</span></div>
                </div>
              )}
          </div>

          {thisError && (
            <div className={`notice ${thisError.fatal ? 'notice--error' : 'notice--info'}`} role="status">
              {thisError.fatal ? <TriangleAlert size={14} /> : <Loader2 size={14} className="spin" />}
              <span>{thisError.message}</span>
              {thisError.fatal && <button className="btn btn-ghost btn-sm" onClick={retry}><RotateCcw size={12} /> Retry</button>}
            </div>
          )}

          {/* Main controls */}
          <div className="player-controls">
            <button className={`btn btn-icon btn-ghost ${shuffle ? 'is-active' : ''}`} onClick={toggleShuffle} aria-pressed={shuffle} aria-label="Shuffle" disabled={!isThisTrack}>
              <Shuffle size={18} />
            </button>
            <button className="btn btn-icon btn-ghost player-controls__skip" onClick={prev} aria-label="Previous" disabled={!isThisTrack}>
              <SkipBack size={22} />
            </button>
            <button className={`player-play ${showPause ? 'is-playing' : ''}`} onClick={handleMainPlay} aria-label={showPause ? 'Pause' : 'Play'}>
              {isThisTrack && buffering && !playing
                ? <Loader2 size={28} className="spin" />
                : showPause ? <Pause size={28} /> : <Play size={28} style={{ marginLeft: 3 }} />}
            </button>
            <button className="btn btn-icon btn-ghost player-controls__skip" onClick={next} aria-label="Next" disabled={!multiple}>
              <SkipForward size={22} />
            </button>
            <button className={`btn btn-icon btn-ghost ${repeat !== 'off' ? 'is-active' : ''}`} onClick={cycleRepeat} aria-label={`Repeat: ${repeat}`} disabled={!isThisTrack}>
              <RepeatIcon size={18} />
            </button>
          </div>

          {!isThisTrack && track && (
            <p className="player-hint">Now playing: <strong>{track.title}</strong>. Press play to switch to this song.</p>
          )}

          <div className="player-secondary">
            {volumeSupported ? (
              <div className="player-volume">
                <button className="btn btn-icon btn-ghost" onClick={toggleMute} aria-label={muted ? 'Unmute' : 'Mute'}>
                  {muted || volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
                </button>
                <input
                  type="range" min={0} max={1} step={0.02}
                  value={muted ? 0 : volume}
                  onChange={e => changeVolume(parseFloat(e.target.value))}
                  style={{ background: `linear-gradient(90deg, var(--neon-blue) ${(muted ? 0 : volume) * 100}%, var(--bg-surface) ${(muted ? 0 : volume) * 100}%)` }}
                  aria-label="Volume"
                />
              </div>
            ) : <span className="player-volume-note">Use your device buttons to change volume</span>}

            <div className="player-secondary__btns">
              <div className="speed-picker">
                <button className={`btn btn-ghost btn-sm ${speed !== 1 ? 'is-active' : ''}`} onClick={() => setShowSpeeds(s => !s)} aria-label="Playback speed" aria-expanded={showSpeeds}>
                  {speed}×
                </button>
                {showSpeeds && (
                  <>
                    <div className="click-away" onClick={() => setShowSpeeds(false)} />
                    <div className="speed-picker__menu" role="menu">
                      {SPEEDS.map(s => (
                        <button key={s} role="menuitemradio" aria-checked={speed === s} className={speed === s ? 'active' : ''} onClick={() => { changeSpeed(s); setShowSpeeds(false) }}>
                          {s}×
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
              <button className="btn btn-ghost btn-sm" onClick={openQueue} aria-label="Open queue"><ListMusic size={16} /> Queue</button>
            </div>
          </div>

          {/* Actions */}
          <div className="player-actions">
            <LikeButton audioId={id} likeCount={post.likeCount || 0} size="lg" postOwnerId={post.uid} postTitle={post.title} checkOnMount onRequireAuth={() => openAuth('Sign in to like songs.')} />
            <button className="btn" onClick={() => (user ? openAddToPlaylist(post) : openAuth('Sign in to save songs to your playlists.'))}>
              <ListPlus size={17} /> Save
            </button>
            <button className="btn" onClick={handleShare}><Share2 size={17} /> Share</button>
            <TrackMenu inline track={post} onDeleted={() => navigate(artistPath(post.uid))} onUpdated={updated => setPost(p => ({ ...p, ...updated }))} />
          </div>

          <Link to={artistPath(post.uid)} className="uploader-chip">
            <Avatar src={post.creatorPhotoURL} name={post.creatorName || artist} size={32} />
            <span>
              <small>Uploaded by</small>
              <strong>{post.creatorName || artist}</strong>
            </span>
          </Link>
        </section>

        <section className="player-details">
          {(post.description || post.tags?.length > 0) && (
            <div className="panel">
              {post.description && <p className="panel__text">{post.description}</p>}
              {post.tags?.length > 0 && (
                <div className="audio-card__tags">
                  {post.tags.map(tag => <span key={tag} className="tag">#{tag}</span>)}
                </div>
              )}
            </div>
          )}

          {albumTracks.length > 1 && (
            <div className="panel">
              <div className="panel__head">
                <h2 className="panel__title"><Disc3 size={14} /> From {post.albumName || 'this album'}</h2>
                <Link to={`/album/${post.albumId}`} className="panel__link">View album</Link>
              </div>
              {albumTracks.map((t, i) => (
                <TrackRow key={t.id} track={t} list={albumTracks} index={t.trackNumber || i + 1} showArt={false} />
              ))}
            </div>
          )}

          <div className="neon-divider" />
          <div id="comments" ref={commentsRef} className="player-comments">
            <CommentsSection audioId={id} ownerId={post.uid} audioTitle={post.title} />
          </div>
        </section>
      </div>
    </div>
  )
}
