import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Play, Shuffle, Share2, Pencil, LogOut, Flag, CloudUpload, Disc3, Music2, ListMusic, EyeOff, ChevronLeft, RotateCcw,
} from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { usePlayerActions } from '../contexts/PlayerContext'
import { fetchCreatorPosts, fetchUser, invalidateCatalog } from '../services/catalog'
import { groupAlbums, getArtistName, releaseSortValue, releaseYear, tsToDate } from '../utils/tracks'
import { normalizePlaylists } from '../contexts/PlaylistsContext'
import { shareUrls, shareWithToast } from '../utils/share'
import { shuffleArray } from '../utils/queue'
import Avatar from '../components/common/Avatar'
import TrackRow from '../components/audio/TrackRow'
import AlbumCard from '../components/cards/AlbumCard'
import PlaylistCard from '../components/cards/PlaylistCard'
import EditProfileModal from '../components/profile/EditProfileModal'
import ReportModal from '../components/ui/ReportModal'

const SINGLES_PREVIEW = 10

const sameName = (a, b) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase()

export default function ArtistPage() {
  const { uid } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const creditParam = (params.get('name') || '').trim()
  const { user, profile: myProfile, isOwner, loading: authLoading, signOut, refreshProfile } = useAuth()
  const toast = useToast()
  const { playTrack } = usePlayerActions()
  const isMe = !!user && user.uid === uid

  const [other, setOther] = useState(null)
  const [userState, setUserState] = useState('loading') // loading | ready | missing | error
  const [posts, setPosts] = useState([])
  const [postsState, setPostsState] = useState('loading') // loading | ready | error
  const [showAllSingles, setShowAllSingles] = useState(false)
  const [showEdit, setShowEdit] = useState(false)
  const [showReport, setShowReport] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  // Profile document (your own comes live from AuthContext).
  useEffect(() => {
    if (isMe) return undefined
    let cancelled = false
    setUserState('loading')
    fetchUser(uid)
      .then(u => { if (!cancelled) { setOther(u); setUserState(u ? 'ready' : 'missing') } })
      .catch(() => { if (!cancelled) setUserState('error') })
    return () => { cancelled = true }
  }, [uid, isMe, reloadKey])

  // Uploads (owner and site admin also see moderator-hidden ones).
  const seeHidden = isMe || isOwner
  useEffect(() => {
    let cancelled = false
    setPostsState('loading')
    fetchCreatorPosts(uid, { size: 300, includeHidden: seeHidden })
      .then(list => { if (!cancelled) { setPosts(list); setPostsState('ready') } })
      .catch(() => { if (!cancelled) setPostsState('error') })
    return () => { cancelled = true }
  }, [uid, seeHidden, reloadKey])

  const artist = isMe ? myProfile : other
  const mainName = (artist && (artist.artistName || artist.displayName)) || ''
  const visiblePosts = useMemo(() => posts.filter(p => p.hidden !== true), [posts])
  const hiddenPosts = useMemo(() => (seeHidden ? posts.filter(p => p.hidden === true) : []), [posts, seeHidden])

  // ?name= narrows the page to songs credited to that name (an uploader can
  // release under several names, or feature other artists).
  const creditName = creditParam && !sameName(creditParam, mainName) ? creditParam : ''
  const credited = useMemo(() => {
    if (!creditName) return visiblePosts
    return visiblePosts.filter(p => sameName(getArtistName(p), creditName) || sameName(p.albumArtist, creditName))
  }, [visiblePosts, creditName])
  const filterActive = !!creditName && credited.length > 0
  const shown = filterActive ? credited : visiblePosts

  const albums = useMemo(() => groupAlbums(shown), [shown])
  const singles = useMemo(
    () => shown.filter(p => !p.albumId).sort((a, b) => releaseSortValue(b) - releaseSortValue(a)),
    [shown],
  )
  const popular = useMemo(
    () => shown.filter(p => (p.likeCount || 0) > 0).sort((a, b) => (b.likeCount || 0) - (a.likeCount || 0)).slice(0, 5),
    [shown],
  )
  const playOrder = useMemo(() => {
    const out = []
    albums.forEach(a => a.tracks.forEach(t => out.push(t)))
    singles.forEach(t => out.push(t))
    return out
  }, [albums, singles])
  const playlists = useMemo(() => normalizePlaylists(artist && artist.playlists), [artist])

  const displayName = filterActive ? creditName : (mainName || getArtistName(visiblePosts[0] || {}) || 'Artist')
  const joined = artist && tsToDate(artist.joinedAt)

  const playAll = useCallback(shuffle => {
    if (!playOrder.length) return
    const list = shuffle ? shuffleArray(playOrder) : playOrder
    playTrack(list[0], list)
  }, [playOrder, playTrack])

  const share = () => shareWithToast(toast, {
    title: displayName,
    text: `${displayName} on ShadowVoltix`,
    url: filterActive ? `${shareUrls.artist(uid)}?name=${encodeURIComponent(creditName)}` : shareUrls.artist(uid),
  })

  const onPostChanged = () => { invalidateCatalog(`creator:${uid}`); setReloadKey(k => k + 1) }

  // ── states ──
  const ownPending = isMe && authLoading && !myProfile
  if (ownPending || (!isMe && userState === 'loading' && postsState === 'loading')) {
    return <div className="page-center"><div className="spinner" aria-label="Loading" /></div>
  }

  if (!isMe && userState === 'error' && postsState !== 'ready') {
    return (
      <div className="page">
        <div className="empty-state">
          <h1 className="empty-state__title">Connection problem</h1>
          <p className="text-muted">Could not load this artist. Check your connection and try again.</p>
          <div className="empty-state__actions">
            <button type="button" className="btn btn-primary" onClick={() => { invalidateCatalog(`user:${uid}`); setReloadKey(k => k + 1) }}><RotateCcw size={15} /> Retry</button>
            <Link to="/" className="btn btn-ghost">Back home</Link>
          </div>
        </div>
      </div>
    )
  }

  if (!isMe && userState === 'missing' && postsState === 'ready' && !visiblePosts.length) {
    return (
      <div className="page">
        <div className="empty-state">
          <h1 className="empty-state__title">Artist not found</h1>
          <p className="text-muted">This artist page doesn’t exist or has been removed.</p>
          <Link to="/discover" className="btn btn-ghost">Discover music</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="page artist-page">
      {!isMe && (
        <button type="button" className="back-btn" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}>
          <ChevronLeft size={16} /> Back
        </button>
      )}

      <header className="artist-hero">
        <Avatar src={artist && artist.photoURL} name={displayName} size={128} priority className="artist-hero__avatar" />
        <div className="artist-hero__info">
          <p className="artist-hero__kicker">Artist</p>
          <h1 className="artist-hero__name">{displayName}</h1>
          {filterActive && (
            <p className="artist-hero__credit">
              Uploaded by <Link to={`/artist/${uid}`} className="artist-link">{mainName || 'this creator'}</Link>
            </p>
          )}
          {!filterActive && artist && artist.artistName && artist.displayName && !sameName(artist.artistName, artist.displayName) && (
            <p className="artist-hero__credit">{artist.displayName}</p>
          )}
          {artist && artist.bio && !filterActive && <p className="artist-hero__bio">{artist.bio}</p>}
          <p className="artist-hero__stats">
            <span>{shown.length} song{shown.length === 1 ? '' : 's'}</span>
            {albums.length > 0 && <><span className="dot-sep" aria-hidden="true">·</span><span>{albums.length} album{albums.length === 1 ? '' : 's'}</span></>}
            {!filterActive && artist && (artist.likesReceived || 0) > 0 && <><span className="dot-sep" aria-hidden="true">·</span><span>{artist.likesReceived} like{artist.likesReceived === 1 ? '' : 's'}</span></>}
            {joined && !filterActive && <><span className="dot-sep" aria-hidden="true">·</span><span>Joined {formatDistanceToNow(joined, { addSuffix: true })}</span></>}
          </p>
          <div className="artist-hero__actions">
            <button type="button" className="btn btn-primary" onClick={() => playAll(false)} disabled={!playOrder.length}><Play size={16} /> Play</button>
            <button type="button" className="btn btn-secondary" onClick={() => playAll(true)} disabled={playOrder.length < 2}><Shuffle size={16} /> Shuffle</button>
            <button type="button" className="btn btn-ghost" onClick={share}><Share2 size={16} /> Share</button>
            {isMe && (
              <>
                <button type="button" className="btn btn-ghost" onClick={() => setShowEdit(true)}><Pencil size={15} /> Edit profile</button>
                <Link to="/studio" className="btn btn-ghost"><CloudUpload size={15} /> Upload</Link>
                <button type="button" className="btn btn-ghost is-danger" onClick={async () => { await signOut(); navigate('/') }}><LogOut size={15} /> Sign out</button>
              </>
            )}
            {!isMe && user && (
              <button type="button" className="btn btn-ghost text-muted" onClick={() => setShowReport(true)}><Flag size={14} /> Report</button>
            )}
          </div>
        </div>
      </header>

      {creditName && !filterActive && postsState === 'ready' && (
        <p className="notice notice--info">No songs are credited to “{creditName}” yet — showing everything from this artist.</p>
      )}

      {postsState === 'error' && (
        <div className="notice notice--error">
          Could not load songs. <button type="button" className="link-btn" onClick={() => { invalidateCatalog(`creator:${uid}`); setReloadKey(k => k + 1) }}>Retry</button>
        </div>
      )}

      {postsState === 'loading' && <div className="page-center page-center--inline"><div className="spinner" aria-label="Loading songs" /></div>}

      {postsState === 'ready' && !shown.length && (
        <div className="empty-state empty-state--inline">
          <Music2 size={32} className="text-muted" aria-hidden="true" />
          <p className="text-muted">{isMe ? 'You haven’t published any songs yet.' : 'No public songs from this artist yet.'}</p>
          {isMe && <Link to="/studio" className="btn btn-primary"><CloudUpload size={16} /> Open Upload Studio</Link>}
        </div>
      )}

      {popular.length >= 3 && (
        <section className="section">
          <div className="section-header"><h2 className="section-title">Popular</h2></div>
          <div className="track-list">
            {popular.map((t, i) => <TrackRow key={t.id} track={t} list={popular} index={i + 1} showAlbum onDeleted={onPostChanged} onUpdated={onPostChanged} />)}
          </div>
        </section>
      )}

      {albums.length > 0 && (
        <section className="section">
          <div className="section-header"><h2 className="section-title"><Disc3 size={18} aria-hidden="true" /> Albums &amp; EPs</h2></div>
          <div className="card-grid">
            {albums.map(a => <AlbumCard key={a.albumId} album={a} showArtist={false} />)}
          </div>
        </section>
      )}

      {singles.length > 0 && (
        <section className="section">
          <div className="section-header">
            <h2 className="section-title"><Music2 size={18} aria-hidden="true" /> {albums.length ? 'Singles' : 'Songs'}</h2>
            {singles.length > SINGLES_PREVIEW && (
              <button type="button" className="link-btn" onClick={() => setShowAllSingles(v => !v)}>
                {showAllSingles ? 'Show less' : `Show all ${singles.length}`}
              </button>
            )}
          </div>
          <div className="track-list">
            {(showAllSingles ? singles : singles.slice(0, SINGLES_PREVIEW)).map(t => (
              <TrackRow key={t.id} track={t} list={singles} extraMeta={releaseYear(t)} onDeleted={onPostChanged} onUpdated={onPostChanged} />
            ))}
          </div>
        </section>
      )}

      {playlists.length > 0 && !filterActive && (
        <section className="section">
          <div className="section-header"><h2 className="section-title"><ListMusic size={18} aria-hidden="true" /> Public playlists</h2></div>
          <div className="card-grid">
            {playlists.map(p => <PlaylistCard key={p.id} playlist={p} ownerUid={uid} />)}
          </div>
        </section>
      )}

      {hiddenPosts.length > 0 && (
        <section className="section">
          <div className="section-header"><h2 className="section-title"><EyeOff size={18} aria-hidden="true" /> Hidden by moderators</h2></div>
          <p className="field-hint">Only {isMe ? 'you' : 'the uploader'} and site admins can see these songs.</p>
          <div className="track-list">
            {hiddenPosts.map(t => <TrackRow key={t.id} track={t} list={hiddenPosts} showAlbum onDeleted={onPostChanged} onUpdated={onPostChanged} />)}
          </div>
        </section>
      )}

      {showEdit && (
        <EditProfileModal
          profile={myProfile}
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
