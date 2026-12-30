import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { History, ListMusic, Plus, LogIn, ListOrdered, Settings, CloudUpload, UserRound, Gauge, X } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useUI } from '../contexts/UIContext'
import { useToast } from '../contexts/ToastContext'
import { useSettings } from '../contexts/SettingsContext'
import { usePlaylists } from '../contexts/PlaylistsContext'
import { usePlayerState } from '../contexts/PlayerContext'
import { fetchPostsByIds } from '../services/catalog'
import { getRecentlyPlayed, removeRecentlyPlayed, clearRecentlyPlayed } from '../utils/recentlyPlayed'
import TrackRow from '../components/audio/TrackRow'
import PlaylistCard from '../components/cards/PlaylistCard'
import { PLAYLIST_NAME_MAX } from '../config/constants'

const RECENT_SHOWN = 12

function NewPlaylistForm({ onDone }) {
  const { createPlaylist } = usePlaylists()
  const toast = useToast()
  const [name, setName] = useState('')
  const [isPublic, setIsPublic] = useState(false)
  const [busy, setBusy] = useState(false)
  const submit = async e => {
    e.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    try {
      const p = await createPlaylist({ name, isPublic })
      toast.success(`Created ${p.name}`)
      onDone()
    } catch (err) {
      toast.error(err.message || 'Could not create the playlist.')
      setBusy(false)
    }
  }
  return (
    <form className="panel library-new" onSubmit={submit}>
      <div className="form-group">
        <label className="form-label" htmlFor="lib-pl-name">Playlist name</label>
        <input id="lib-pl-name" className="form-input" value={name} onChange={e => setName(e.target.value)} maxLength={PLAYLIST_NAME_MAX} autoFocus required />
      </div>
      <div className="visibility-options" role="radiogroup" aria-label="Who can see it">
        <label className={`visibility-option${!isPublic ? ' is-active' : ''}`}>
          <input type="radio" name="lib-vis" checked={!isPublic} onChange={() => setIsPublic(false)} />
          <span><strong>Private</strong> — saved on this device only</span>
        </label>
        <label className={`visibility-option${isPublic ? ' is-active' : ''}`}>
          <input type="radio" name="lib-vis" checked={isPublic} onChange={() => setIsPublic(true)} />
          <span><strong>Public</strong> — shown on your artist page, anyone can listen</span>
        </label>
      </div>
      <div className="sheet__actions">
        <button type="button" className="btn btn-ghost" onClick={onDone} disabled={busy}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>Create</button>
      </div>
    </form>
  )
}

export default function LibraryPage() {
  const { user } = useAuth()
  const { openAuth, openQueue, openSettings } = useUI()
  const { lowData, setSetting } = useSettings()
  const { playlists } = usePlaylists()
  const { queue, track } = usePlayerState()
  const [recent, setRecent] = useState(() => getRecentlyPlayed())
  const [creating, setCreating] = useState(false)
  const [showAll, setShowAll] = useState(false)

  // Refresh the locally saved history so deleted or hidden songs drop out
  // and titles/artwork stay current.
  const recentIds = useMemo(() => recent.map(t => t.id).join(','), [recent])
  useEffect(() => {
    const ids = recentIds ? recentIds.split(',') : []
    if (!ids.length) return undefined
    let cancelled = false
    fetchPostsByIds(ids.slice(0, 40))
      .then(fresh => {
        if (cancelled) return
        const live = new Set(fresh.map(t => t.id))
        const gone = ids.filter(id => !live.has(id))
        if (gone.length) removeRecentlyPlayed(gone)
        setRecent(fresh)
      })
      .catch(() => { /* offline — keep the saved snapshot */ })
    return () => { cancelled = true }
    // Only on first load: the list itself is what we refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const shownRecent = showAll ? recent : recent.slice(0, RECENT_SHOWN)

  return (
    <div className="page library-page">
      <header className="page-header">
        <div>
          <h1 className="page-title">Your Library</h1>
          <p className="page-subtitle">Playlists, listening history and your queue.</p>
        </div>
      </header>

      <div className="library-shortcuts">
        <button type="button" className="shortcut" onClick={openQueue} disabled={!track}>
          <ListOrdered size={18} aria-hidden="true" />
          <span>Queue{queue.length ? ` (${queue.length})` : ''}</span>
        </button>
        {user ? (
          <>
            <Link to={`/artist/${user.uid}`} className="shortcut"><UserRound size={18} aria-hidden="true" /><span>Your artist page</span></Link>
            <Link to="/studio" className="shortcut"><CloudUpload size={18} aria-hidden="true" /><span>Upload Studio</span></Link>
          </>
        ) : (
          <button type="button" className="shortcut" onClick={() => openAuth('Sign in to upload music and save playlists.')}>
            <LogIn size={18} aria-hidden="true" /><span>Sign in</span>
          </button>
        )}
        <button type="button" className="shortcut" onClick={openSettings}><Settings size={18} aria-hidden="true" /><span>Settings</span></button>
      </div>

      <label className="panel library-lowdata">
        <Gauge size={18} className="text-accent" aria-hidden="true" />
        <span className="library-lowdata__text">
          <strong>Low-Data Mode</strong>
          <span className="text-muted">Fewer images and no preloading — playback quality stays the same.</span>
        </span>
        <span className="switch">
          <input type="checkbox" checked={lowData} onChange={e => setSetting('lowData', e.target.checked)} aria-label="Low-Data Mode" />
          <span className="switch__track" aria-hidden="true"><span className="switch__thumb" /></span>
        </span>
      </label>

      <section className="section">
        <div className="section-header">
          <h2 className="section-title"><ListMusic size={18} aria-hidden="true" /> Playlists</h2>
          {user && !creating && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCreating(true)}><Plus size={14} /> New playlist</button>
          )}
        </div>
        {!user && (
          <div className="empty-state empty-state--inline">
            <p className="text-muted">Sign in to create playlists. Listening never needs an account.</p>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => openAuth('Sign in to save playlists.')}><LogIn size={14} /> Sign in</button>
          </div>
        )}
        {user && creating && <NewPlaylistForm onDone={() => setCreating(false)} />}
        {user && !playlists.length && !creating && (
          <p className="empty-note">No playlists yet. Create one, or use “Add to playlist” from any song’s ⋮ menu.</p>
        )}
        {user && playlists.length > 0 && (
          <div className="card-grid">
            {playlists.map(p => (
              <PlaylistCard key={p.id} playlist={p} ownerUid={user.uid} local={!p.isPublic} />
            ))}
          </div>
        )}
      </section>

      <section className="section">
        <div className="section-header">
          <h2 className="section-title"><History size={18} aria-hidden="true" /> Recently played</h2>
          {recent.length > 0 && (
            <button type="button" className="link-btn" onClick={() => { clearRecentlyPlayed(); setRecent([]) }}><X size={13} /> Clear</button>
          )}
        </div>
        {!recent.length && <p className="empty-note">Songs you play appear here (saved on this device only).</p>}
        {recent.length > 0 && (
          <div className="track-list">
            {shownRecent.map(t => <TrackRow key={t.id} track={t} list={recent} showAlbum />)}
          </div>
        )}
        {recent.length > RECENT_SHOWN && (
          <button type="button" className="link-btn" onClick={() => setShowAll(v => !v)}>{showAll ? 'Show less' : `Show all ${recent.length}`}</button>
        )}
      </section>
    </div>
  )
}
