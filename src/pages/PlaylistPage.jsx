import { useEffect, useState, useCallback } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { ChevronLeft, Play, Shuffle, Share2, ListMusic, Trash2, Globe, Lock, Pencil, Check, X } from 'lucide-react'
import TopBar from '../components/layout/TopBar'
import TrackRow from '../components/audio/TrackRow'
import ConfirmModal from '../components/ui/ConfirmModal'
import { useAuth } from '../contexts/AuthContext'
import { usePlayer } from '../contexts/PlayerContext'
import { useToast } from '../contexts/ToastContext'
import { getPlaylists, updatePlaylist, deletePlaylist, removeTrackFromPlaylist } from '../utils/playlists'
import { fetchPostsByIds } from '../utils/catalog'
import { postToTrack, shareLink } from '../utils/tracks'
import { useCatalogRefresh } from '../utils/catalogEvents'
import { PageMessage } from './AlbumPage'

// Public playlist page — guests can open and play any playlist the owner has
// shown on their profile (or that was shared with them by link).
export default function PlaylistPage() {
  const { uid, playlistId } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { user } = useAuth()
  const { playTrack, shuffle, toggleShuffle } = usePlayer()
  const [state, setState] = useState({ loading: true })
  const [editing, setEditing] = useState(false)
  const [nameDraft, setNameDraft] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const isMine = user?.uid === uid

  const load = useCallback(async () => {
    try {
      const { profile, playlists } = await getPlaylists(uid)
      const pl = playlists.find(p => p.id === playlistId)
      if (!pl) { setState({ loading: false, missing: true }); return }
      const tracks = await fetchPostsByIds(pl.trackIds || [])
      setState({ loading: false, pl, tracks, ownerName: profile?.displayName || 'a listener' })
    } catch {
      setState({ loading: false, error: true })
    }
  }, [uid, playlistId])

  useEffect(() => { setState({ loading: true }); load() }, [load])

  // Songs deleted → refresh quietly so removed tracks drop out
  useCatalogRefresh(() => { load() })

  if (state.loading) return <div className="page-loading"><div className="spinner" /></div>
  if (state.error) return <PageMessage icon="📡" title="Couldn't load playlist" text="Check your connection and try again." onBack={() => navigate(-1)} />
  if (state.missing) return <PageMessage icon="🎶" title="Playlist not found" text="It may have been deleted." onBack={() => navigate('/')} />

  const { pl, tracks, ownerName } = state

  function playAll(shuffled) {
    if (!tracks.length) return
    if (shuffled !== shuffle) toggleShuffle()
    const list = tracks.map(postToTrack)
    playTrack(shuffled ? list[Math.floor(Math.random() * list.length)] : list[0], list)
  }

  async function run(fn, okMsg) {
    try { await fn(); await load(); if (okMsg) toast.success(okMsg) } catch (e) { toast.error(e.message || 'Something went wrong.') }
  }

  return (
    <div className="page-enter">
      <TopBar />
      <div className="container" style={{ paddingTop: '1rem' }}>
        <button className="btn btn-ghost sm" style={{ marginBottom: '1rem' }} onClick={() => navigate(-1)}><ChevronLeft size={16} /> Back</button>

        <div className="collection-header">
          <div className="collection-header__art playlist-art" style={{ width: 140, height: 140 }}><ListMusic size={48} /></div>
          <div className="collection-header__info">
            <span className="eyebrow">{pl.isPublic ? <><Globe size={12} /> Public playlist</> : <><Lock size={12} /> Unlisted playlist</>}</span>
            {editing ? (
              <form style={{ display: 'flex', gap: '0.35rem' }} onSubmit={e => { e.preventDefault(); run(() => updatePlaylist(uid, pl.id, { name: nameDraft }), 'Renamed'); setEditing(false) }}>
                <input type="text" value={nameDraft} onChange={e => setNameDraft(e.target.value)} maxLength={60} autoFocus aria-label="Playlist name" />
                <button className="btn btn-icon btn-primary" type="submit" aria-label="Save name"><Check size={16} /></button>
                <button className="btn btn-icon btn-ghost" type="button" onClick={() => setEditing(false)} aria-label="Cancel"><X size={16} /></button>
              </form>
            ) : (
              <h1 className="collection-title">{pl.name}</h1>
            )}
            <div className="text-muted" style={{ fontSize: '0.78rem' }}>
              By <Link to={`/profile/${uid}`}>{ownerName}</Link> · {tracks.length} song{tracks.length === 1 ? '' : 's'}
            </div>
            {pl.description && <p className="text-muted" style={{ fontSize: '0.82rem', marginTop: '0.35rem' }}>{pl.description}</p>}
          </div>
        </div>

        <div className="collection-actions">
          <button className="btn btn-primary" onClick={() => playAll(false)} disabled={!tracks.length}><Play size={16} /> Play</button>
          <button className="btn btn-ghost" onClick={() => playAll(true)} disabled={!tracks.length}><Shuffle size={16} /> Shuffle</button>
          <button className="btn btn-ghost" onClick={() => shareLink({ title: pl.name, path: `/playlist/${uid}/${pl.id}` }, toast)}><Share2 size={16} /> Share</button>
        </div>

        {isMine && (
          <div className="collection-actions" style={{ marginTop: '-0.5rem' }}>
            <button className="btn btn-ghost sm" onClick={() => { setNameDraft(pl.name); setEditing(true) }}><Pencil size={13} /> Rename</button>
            <button className="btn btn-ghost sm" onClick={() => run(() => updatePlaylist(uid, pl.id, { isPublic: !pl.isPublic }), pl.isPublic ? 'Hidden from your profile' : 'Shown on your profile')}>
              {pl.isPublic ? <><Lock size={13} /> Hide from profile</> : <><Globe size={13} /> Show on profile</>}
            </button>
            <button className="btn btn-ghost sm danger" onClick={() => setConfirmDelete(true)}><Trash2 size={13} /> Delete</button>
          </div>
        )}
        {isMine && !pl.isPublic && (
          <p className="text-muted" style={{ fontSize: '0.72rem', marginBottom: '0.75rem' }}>
            Unlisted playlists are hidden from your profile, but anyone with the link can still open them.
          </p>
        )}

        {tracks.length === 0 ? (
          <p className="text-muted" style={{ textAlign: 'center', padding: '2rem', fontSize: '0.85rem' }}>
            {isMine ? 'This playlist is empty. Add songs from any song’s ⋯ menu.' : 'This playlist is empty.'}
          </p>
        ) : (
          <div className="track-list">
            {tracks.map(t => (
              <TrackRow
                key={t.id}
                post={t}
                queue={tracks}
                showAlbum
                onRemove={isMine ? () => run(() => removeTrackFromPlaylist(uid, pl.id, t.id), 'Removed from playlist') : undefined}
                removeLabel="Remove from playlist"
              />
            ))}
          </div>
        )}
      </div>
      {confirmDelete && (
        <ConfirmModal
          title="Delete playlist?"
          message={`"${pl.name}" will be deleted. The songs themselves are not affected.`}
          confirmLabel="Delete"
          onConfirm={async () => { await deletePlaylist(uid, pl.id); toast.success('Playlist deleted'); navigate('/library') }}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </div>
  )
}
