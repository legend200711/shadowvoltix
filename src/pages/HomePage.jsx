import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { collection, query, orderBy, where, limit, startAfter, getDocs } from 'firebase/firestore'
import { Compass, CloudUpload, Flame, Users, History, Play, Pause, Disc3, RotateCcw } from 'lucide-react'
import { db } from '../firebase/config'
import { useAuth } from '../contexts/AuthContext'
import { useUI } from '../contexts/UIContext'
import { useSettings } from '../contexts/SettingsContext'
import { usePlayerActions, useNowPlaying } from '../contexts/PlayerContext'
import { fetchTrending, fetchArtists, withTimeout } from '../services/catalog'
import { getRecentlyPlayed } from '../utils/recentlyPlayed'
import { sortTracksInAlbum } from '../utils/tracks'
import { CATEGORIES as CATEGORY_LIST, CATEGORY_ICONS } from '../config/constants'
import AudioCard from '../components/audio/AudioCard'
import TrackRow from '../components/audio/TrackRow'
import ArtistCard from '../components/cards/ArtistCard'
import Artwork from '../components/common/Artwork'
import ArtistLink from '../components/common/ArtistLink'

const CATEGORIES = [
  { id: 'all', label: 'All', icon: '🔊' },
  { id: 'Trending', label: 'Trending', icon: '🔥' },
  ...CATEGORY_LIST.map(c => ({
    id: c,
    label: { Remix: 'Remixes', Instrumental: 'Instrumentals', 'Sound Effects': 'SFX', Podcast: 'Podcasts' }[c] || c,
    icon: CATEGORY_ICONS[c],
  })),
]
const CATEGORY_IDS = CATEGORIES.map(c => c.id)

const PAGE_SIZE = 10
const LOAD_TIMEOUT_MS = 12000 // never spin forever
const hasIO = typeof window !== 'undefined' && 'IntersectionObserver' in window

// Same queries (and therefore the same existing indexes) as before.
function buildQuery(cat, after = null) {
  const parts = [collection(db, 'audioPosts'), where('hidden', '==', false)]
  if (cat === 'Trending') parts.push(orderBy('likeCount', 'desc'), orderBy('createdAt', 'desc'))
  else if (cat === 'all') parts.push(orderBy('createdAt', 'desc'))
  else parts.push(where('category', '==', cat), orderBy('createdAt', 'desc'))
  if (after) parts.push(startAfter(after))
  parts.push(limit(PAGE_SIZE))
  return query(...parts)
}

function classifyError(err) {
  const code = (err && err.code) || ''
  if (code === 'permission-denied') return 'permission'
  if (code === 'unavailable') return 'offline'
  if (code === 'not-found') return 'not-found'
  if (code === 'failed-precondition') return 'index' // missing index
  if (code === 'resource-exhausted') return 'quota'
  if (code === 'timeout') return 'timeout'
  return 'unknown'
}

const ERROR_MESSAGES = {
  permission: 'Permission denied. Check your Firestore security rules.',
  offline: 'Unable to connect to ShadowVoltix Audio. Check your connection.',
  'not-found': 'Firestore database not found. Please create the database in Firebase Console.',
  index: 'A required database index is missing. Run: firebase deploy --only firestore:indexes',
  quota: 'Firebase quota exceeded. Please try again later.',
  timeout: 'Request timed out. Unable to connect to ShadowVoltix Audio.',
  unknown: 'Unable to connect to ShadowVoltix Audio.',
}

/**
 * Several tracks of one album uploaded together would flood the feed, so
 * consecutive album tracks are shown as one album entry.
 */
function collapseAlbums(posts) {
  const out = []
  const byAlbum = new Map()
  for (const p of posts) {
    if (p.albumId) {
      const entry = byAlbum.get(p.albumId)
      if (entry) { entry.tracks.push(p); continue }
      const e = { type: 'album', key: `album:${p.albumId}`, albumId: p.albumId, tracks: [p] }
      byAlbum.set(p.albumId, e)
      out.push(e)
    } else {
      out.push({ type: 'post', key: p.id, post: p })
    }
  }
  return out.map(e => (e.type === 'album' && e.tracks.length === 1 ? { type: 'post', key: e.tracks[0].id, post: e.tracks[0] } : e))
}

const FeedAlbumCard = memo(function FeedAlbumCard({ entry }) {
  const tracks = useMemo(() => sortTracksInAlbum(entry.tracks), [entry.tracks])
  const first = tracks[0]
  const { playTrack, togglePlay } = usePlayerActions()
  const { trackId, playing } = useNowPlaying()
  const isCurrent = !!trackId && tracks.some(t => t.id === trackId)
  const artist = first.albumArtist || first.artistName || first.creatorName
  return (
    <article className={`feed-album${isCurrent ? ' is-current' : ''}`}>
      <Link to={`/album/${entry.albumId}`} className="feed-album__art" aria-label={`Open album ${first.albumName}`}>
        <Artwork src={first.coverURL} alt="" icon={Disc3} />
      </Link>
      <div className="feed-album__body">
        <span className="badge badge-green">New album</span>
        <Link to={`/album/${entry.albumId}`} className="feed-album__title truncate">{first.albumName || 'Album'}</Link>
        <p className="feed-album__artist truncate"><ArtistLink uid={first.uid} name={artist} /></p>
        <p className="feed-album__tracks truncate text-muted">
          {tracks.slice(0, 3).map(t => t.title).join(' · ')}{tracks.length > 3 ? ` · +${tracks.length - 3} more` : ''}
        </p>
      </div>
      <button
        type="button"
        className="feed-album__play"
        onClick={() => (isCurrent ? togglePlay() : playTrack(tracks[0], tracks))}
        aria-label={isCurrent && playing ? 'Pause album' : `Play ${first.albumName}`}
      >
        {isCurrent && playing ? <Pause size={20} /> : <Play size={20} />}
      </button>
    </article>
  )
})

export default function HomePage() {
  const { user } = useAuth()
  const { openAuth } = useUI()
  const { lowData } = useSettings()
  const [params, setParams] = useSearchParams()
  const category = CATEGORY_IDS.includes(params.get('cat')) ? params.get('cat') : 'all'
  const setCategory = c => {
    const next = new URLSearchParams(params)
    if (c === 'all') next.delete('cat'); else next.set('cat', c)
    setParams(next, { replace: true })
  }

  const [posts, setPosts] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const [error, setError] = useState(null)
  const [moreError, setMoreError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)
  const lastDocRef = useRef(null)

  const [trending, setTrending] = useState([])
  const [artists, setArtists] = useState([])
  const [recent] = useState(() => getRecentlyPlayed().slice(0, 6))

  // ── Feed: initial load / category change / retry ──
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    setMoreError(false)
    setPosts([])
    lastDocRef.current = null
    setHasMore(true)
    withTimeout(getDocs(buildQuery(category)), LOAD_TIMEOUT_MS)
      .then(snap => {
        if (cancelled) return
        setPosts(snap.docs.map(d => ({ id: d.id, ...d.data() })))
        lastDocRef.current = snap.docs[snap.docs.length - 1] || null
        setHasMore(snap.docs.length === PAGE_SIZE)
        setLoading(false)
      })
      .catch(err => {
        if (cancelled) return
        console.error('[HomePage] Firestore error:', err && err.code, err && err.message)
        setLoading(false)
        setError(classifyError(err))
      })
    return () => { cancelled = true }
  }, [category, reloadKey])

  // ── Dashboard rows (skipped in Low-Data Mode to save requests) ──
  useEffect(() => {
    if (lowData || category !== 'all') return undefined
    let cancelled = false
    fetchTrending(6).then(list => { if (!cancelled) setTrending(list) }).catch(() => {})
    fetchArtists(12).then(list => { if (!cancelled) setArtists(list) }).catch(() => {})
    return () => { cancelled = true }
  }, [lowData, category, reloadKey])

  const loadMore = useCallback(async () => {
    if (!hasMore || loadingMore || loading || !lastDocRef.current) return
    setLoadingMore(true)
    setMoreError(false)
    try {
      const snap = await withTimeout(getDocs(buildQuery(category, lastDocRef.current)), LOAD_TIMEOUT_MS)
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      setPosts(prev => {
        const seen = new Set(prev.map(p => p.id))
        return prev.concat(data.filter(p => !seen.has(p.id)))
      })
      lastDocRef.current = snap.docs[snap.docs.length - 1] || lastDocRef.current
      setHasMore(snap.docs.length === PAGE_SIZE)
    } catch (err) {
      console.error('[HomePage] loadMore error:', err && err.code, err && err.message)
      setMoreError(true) // keep the feed, offer a retry
    } finally {
      setLoadingMore(false)
    }
  }, [hasMore, loadingMore, loading, category])

  // ── Infinite scroll where supported; a "Load more" button otherwise ──
  const loaderRef = useRef(null)
  useEffect(() => {
    if (!hasIO || !loaderRef.current || moreError) return undefined
    const obs = new IntersectionObserver(entries => {
      if (entries[0] && entries[0].isIntersecting) loadMore()
    }, { rootMargin: '400px 0px' })
    obs.observe(loaderRef.current)
    return () => obs.disconnect()
  }, [loadMore, moreError])

  const feed = useMemo(() => (category === 'Trending' ? posts.map(p => ({ type: 'post', key: p.id, post: p })) : collapseAlbums(posts)), [posts, category])

  return (
    <div className="page home-page">
      <section className="hero-header">
        <div className="hero-header__brand"><span className="glow-text">ShadowVoltix</span></div>
        <div className="hero-header__tagline">Music. Beats. Remixes. Comedy. Podcasts. Anything audio.</div>
        <div className="hero-header__actions">
          <Link to="/discover" className="btn btn-primary"><Compass size={16} /> Discover</Link>
          {user
            ? <Link to="/studio" className="btn btn-secondary"><CloudUpload size={16} /> Upload Studio</Link>
            : <button type="button" className="btn btn-secondary" onClick={() => openAuth('Create a free account to upload your music.')}><CloudUpload size={16} /> Upload your music</button>}
        </div>
        {!user && <p className="hero-header__note">Listen free — no account needed.</p>}
      </section>

      {recent.length > 0 && category === 'all' && (
        <section className="section">
          <div className="section-header">
            <h2 className="section-title"><History size={18} aria-hidden="true" /> Continue listening</h2>
            <Link to="/library" className="link-btn">Library</Link>
          </div>
          <div className="track-list track-list--grid">
            {recent.map(t => <TrackRow key={t.id} track={t} list={recent} />)}
          </div>
        </section>
      )}

      <div className="chips" role="tablist" aria-label="Categories">
        {CATEGORIES.map(cat => (
          <button
            key={cat.id}
            type="button"
            role="tab"
            aria-selected={category === cat.id}
            className={`chip ${category === cat.id ? 'active' : ''}`}
            onClick={() => setCategory(cat.id)}
          >
            <span aria-hidden="true">{cat.icon}</span> {cat.label}
          </button>
        ))}
      </div>

      {category === 'all' && trending.length > 0 && (
        <section className="section">
          <div className="section-header">
            <h2 className="section-title"><Flame size={18} aria-hidden="true" /> Trending now</h2>
            <button type="button" className="link-btn" onClick={() => setCategory('Trending')}>See all</button>
          </div>
          <div className="track-list track-list--grid">
            {trending.map((t, i) => <TrackRow key={t.id} track={t} list={trending} index={i + 1} />)}
          </div>
        </section>
      )}

      {category === 'all' && artists.length > 0 && (
        <section className="section">
          <div className="section-header">
            <h2 className="section-title"><Users size={18} aria-hidden="true" /> Artists</h2>
            <Link to="/discover" className="link-btn">Discover</Link>
          </div>
          <div className="card-row">
            {artists.map(a => <ArtistCard key={a.id} artist={{ ...a, uid: a.id }} />)}
          </div>
        </section>
      )}

      <section className="section feed">
        {category === 'all' && <div className="section-header"><h2 className="section-title">Fresh uploads</h2></div>}
        {loading ? (
          <div className="page-center page-center--inline">
            <div className="spinner" />
            <p className="text-muted">Loading sounds…</p>
          </div>
        ) : error ? (
          <div className="empty-state empty-state--inline">
            <div style={{ fontSize: '2.5rem' }} aria-hidden="true">📡</div>
            <h3 className="empty-state__title">Connection Error</h3>
            <p className="text-muted">{ERROR_MESSAGES[error] || ERROR_MESSAGES.unknown}</p>
            {error === 'not-found' && (
              <p className="panel field-hint">
                <strong>Fix:</strong> Go to{' '}
                <a href="https://console.firebase.google.com/project/shadowvoltix/firestore" target="_blank" rel="noopener noreferrer">Firebase Console → Firestore</a>{' '}
                and click <strong>Create database</strong>.
              </p>
            )}
            {error === 'index' && (
              <p className="panel field-hint"><strong>Fix:</strong> Run <code>firebase deploy --only firestore:indexes</code> in your project directory.</p>
            )}
            <button type="button" className="btn btn-primary" onClick={() => setReloadKey(k => k + 1)}><RotateCcw size={15} /> Retry</button>
          </div>
        ) : posts.length === 0 ? (
          <div className="empty-state empty-state--inline">
            <div style={{ fontSize: '3rem' }} aria-hidden="true">🎧</div>
            <h3 className="empty-state__title">No sounds yet</h3>
            <p className="text-muted">{category === 'all' ? 'Be the first to drop a sound!' : `No ${category} sounds uploaded yet.`}</p>
          </div>
        ) : (
          feed.map(entry => (entry.type === 'album'
            ? <FeedAlbumCard key={entry.key} entry={entry} />
            : <AudioCard key={entry.key} post={entry.post} queue={posts} />))
        )}

        <div ref={loaderRef} style={{ height: 1 }} aria-hidden="true" />
        {loadingMore && <div className="page-center page-center--inline"><div className="spinner spinner--sm" /></div>}
        {!loading && !error && hasMore && posts.length > 0 && !loadingMore && (moreError || !hasIO) && (
          <div className="feed__more">
            {moreError && <p className="text-muted">Couldn’t load more.</p>}
            <button type="button" className="btn btn-ghost" onClick={loadMore}>{moreError ? 'Try again' : 'Load more'}</button>
          </div>
        )}
        {!loading && !hasMore && posts.length > 0 && <p className="feed__end text-muted">You’ve reached the end of the feed.</p>}
      </section>
    </div>
  )
}
