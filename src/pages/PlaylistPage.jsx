import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  Play, Pause, Shuffle, Share2, Pencil, Trash2, Globe, Lock, ChevronLeft, ListMusic, ArrowUp, ArrowDown, MinusCircle, RotateCcw, X,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useToast } from '../contexts/ToastContext'
import { usePlaylists, normalizePlaylists } from '../contexts/PlaylistsContext'
import { usePlayerActions, useNowPlaying } from '../contexts/PlayerContext'
import { fetchPostsByIds, fetchUser } from '../services/catalog'
import { shareUrls, shareWithToast } from '../utils/share'
import { shuffleArray } from '../utils/queue'
import Artwork from '../components/common/Artwork'
import TrackRow from '../components/audio/TrackRow'
import ConfirmModal from '../components/ui/ConfirmModal'
import { PLAYLIST_NAME_MAX, PLAYLIST_DESC_MAX } from '../config/constants'

function EditPlaylistModal({ playlist, onSave, onClose }) {
  const [name, setName] = useState(playlist.name)
  const [description, setDescription] = useState(playlist.description || '')
  const [busy, setBusy] = useState(false)
  const submit = async e => {
    e.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    try { await onSave({ name, description }); onClose() } catch { setBusy(false) }
  }
  return (
    <div className="modal-overlay center" onClick={e => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Edit playlist">
        <div className="modal-header">
          <h3 className="sheet__title">Edit playlist</h3>
          <button type="button" className="btn btn-icon btn-ghost" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <form className="modal-body" onSubmit={submit}>
          <div className="form-group">
            <label className="form-label" htmlFor="pe-name">Name</label>
            <input id="pe-name" className="form-input" value={name} onChange={e => setName(e.target.value)} maxLength={PLAYLIST_NAME_MAX} required />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="pe-desc">Description</label>
            <textarea id="pe-desc" className="form-input" rows={3} value={description} onChange={e => setDescription(e.target.value)} maxLength={PLAYLIST_DESC_MAX} />
          </div>
          <button type="submit" className="btn btn-primary w-full" disabled={busy || !name.trim()}>Save</button>
        </form>
      </div>
    </div>
  )
}

export default function PlaylistPage({ local = false }) {
  const { uid: ownerParam, playlistId } = useParams()
  const navigate = useNavigate()
  const { user, loading: authLoading } = useAuth()
  const toast = useToast()
  const playlistsApi = usePlaylists()
  const { playTrack, togglePlay } = usePlayerActions()
  const { trackId, playing } = useNowPlaying()

  const ownerUid = local ? (user && user.uid) : ownerParam
  const isMine = !!user && user.uid === ownerUid
  const [remote, setRemote] = useState({ state: 'loading', playlist: null, owner: null })
  const [tracks, setTracks] = useState([])
  const [tracksState, setTracksState] = useState('idle')
  const [editing, setEditing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  // Your own playlists come straight from PlaylistsContext; someone else's
  // public playlist is read from their (public) profile document.
  const ownList = isMine ? playlistsApi.findList(playlistId) : null
  useEffect(() => {
    if (local || isMine) return undefined
    let cancelled = false
    setRemote({ state: 'loading', playlist: null, owner: null })
    fetchUser(ownerParam)
      .then(owner => {
        if (cancelled) return
        const p = owner ? normalizePlaylists(owner.playlists).find(x => x.id === playlistId) : null
        setRemote({ state: p ? 'ready' : 'missing', playlist: p || null, owner })
      })
      .catch(() => { if (!cancelled) setRemote({ state: 'error', playlist: null, owner: null }) })
    return () => { cancelled = true }
  }, [local, isMine, ownerParam, playlistId, reloadKey])

  const playlist = isMine ? ownList : remote.playlist
  const idsKey = playlist ? playlist.trackIds.join(',') : ''

  useEffect(() => {
    if (!playlist) return undefined
    let cancelled = false
    if (!playlist.trackIds.length) { setTracks([]); setTracksState('ready'); return undefined }
    setTracksState('loading')
    fetchPostsByIds(playlist.trackIds)
      .then(list => { if (!cancelled) { setTracks(list); setTracksState('ready') } })
      .catch(() => { if (!cancelled) setTracksState('error') })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, reloadKey])

  const isCurrent = !!trackId && tracks.some(t => t.id === trackId)
  const play = useCallback(shuffle => {
    if (!tracks.length) return
    if (!shuffle && isCurrent) { togglePlay(); return }
    const list = shuffle ? shuffleArray(tracks) : tracks
    playTrack(list[0], list)
  }, [tracks, isCurrent, togglePlay, playTrack])

  const ownerName = isMine ? 'You' : (remote.owner && (remote.owner.artistName || remote.owner.displayName)) || ''
  const missing = playlist ? playlist.trackIds.length - tracks.length : 0
  const cover = (playlist && playlist.coverURL) || (tracks.find(t => t.coverURL) || {}).coverURL || null

  const extraActionsFor = useCallback((t, i) => {
    if (!isMine) return []
    const idx = playlist.trackIds.indexOf(t.id)
    return [
      i > 0 && { key: 'up', icon: ArrowUp, label: 'Move up', onClick: () => playlistsApi.moveTrack(playlist.id, idx, playlist.trackIds.indexOf(tracks[i - 1].id)).catch(err => toast.error(err.message)) },
      i < tracks.length - 1 && { key: 'down', icon: ArrowDown, label: 'Move down', onClick: () => playlistsApi.moveTrack(playlist.id, idx, playlist.trackIds.indexOf(tracks[i + 1].id)).catch(err => toast.error(err.message)) },
      { key: 'remove', icon: MinusCircle, label: 'Remove from this playlist', onClick: () => playlistsApi.removeTrack(playlist.id, t.id).catch(err => toast.error(err.message)) },
    ].filter(Boolean)
  }, [isMine, playlist, tracks, playlistsApi, toast])

  // ── states ──
  if (local && authLoading) return <div className="page-center"><div className="spinner" /></div>
  if (local && !user) {
    return (
      <div className="page">
        <div className="empty-state">
          <Lock size={32} className="text-muted" aria-hidden="true" />
          <h1 className="empty-state__title">Private playlist</h1>
          <p className="text-muted">Private playlists are saved on the device of the account that made them. Sign in on that device to open it.</p>
        </div>
      </div>
    )
  }
  if (!isMine && remote.state === 'loading') return <div className="page-center"><div className="spinner" /></div>
  if (!isMine && remote.state === 'error') {
    return (
      <div className="page">
        <div className="empty-state">
          <h1 className="empty-state__title">Connection problem</h1>
          <p className="text-muted">Could not load this playlist.</p>
          <button type="button" className="btn btn-primary" onClick={() => setReloadKey(k => k + 1)}><RotateCcw size={15} /> Retry</button>
        </div>
      </div>
    )
  }
  if (!playlist) {
    return (
      <div className="page">
        <div className="empty-state">
          <ListMusic size={32} className="text-muted" aria-hidden="true" />
          <h1 className="empty-state__title">Playlist not found</h1>
          <p className="text-muted">It may have been deleted or made private.</p>
          <Link to="/library" className="btn btn-ghost">Your library</Link>
        </div>
      </div>
    )
  }

  const isPublic = isMine ? !!(ownList && ownList.isPublic) : !local

  return (
    <div className="page playlist-page">
      <button type="button" className="back-btn" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/library'))}>
        <ChevronLeft size={16} /> Back
      </button>

      <header className="album-hero">
        <Artwork src={cover} alt="" className="album-hero__art" priority icon={ListMusic} />
        <div className="album-hero__info">
          <p className="artist-hero__kicker">{isPublic ? <><Globe size={12} aria-hidden="true" /> Public playlist</> : <><Lock size={12} aria-hidden="true" /> Private · this device</>}</p>
          <h1 className="album-hero__title">{playlist.name}</h1>
          {ownerName && (
            <p className="album-hero__artist">
              {isMine ? 'By you' : <>By <Link to={`/artist/${ownerUid}`} className="artist-link">{ownerName}</Link></>}
            </p>
          )}
          {playlist.description && <p className="artist-hero__bio">{playlist.description}</p>}
          <p className="album-hero__meta">{tracks.length} song{tracks.length === 1 ? '' : 's'}</p>
          <div className="artist-hero__actions">
            <button type="button" className="btn btn-primary" onClick={() => play(false)} disabled={!tracks.length}>
              {isCurrent && playing ? <><Pause size={16} /> Pause</> : <><Play size={16} /> Play</>}
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => play(true)} disabled={tracks.length < 2}><Shuffle size={16} /> Shuffle</button>
            {isPublic && (
              <button type="button" className="btn btn-ghost" onClick={() => shareWithToast(toast, { title: playlist.name, text: `${playlist.name} — playlist on ShadowVoltix`, url: shareUrls.playlist(ownerUid, playlist.id) })}>
                <Share2 size={16} /> Share
              </button>
            )}
            {isMine && (
              <>
                <button type="button" className="btn btn-ghost" onClick={() => setEditing(true)}><Pencil size={15} /> Edit</button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={async () => {
                    try {
                      await playlistsApi.setVisibility(playlist.id, !isPublic)
                      toast.success(isPublic ? 'Playlist is now private (this device only).' : 'Playlist is now public on your profile.')
                      if (isPublic) navigate(`/playlist/local/${playlist.id}`, { replace: true })
                      else navigate(`/playlist/${user.uid}/${playlist.id}`, { replace: true })
                    } catch (err) { toast.error(err.message || 'Could not change visibility.') }
                  }}
                >
                  {isPublic ? <><Lock size={15} /> Make private</> : <><Globe size={15} /> Make public</>}
                </button>
                <button type="button" className="btn btn-ghost is-danger" onClick={() => setConfirmDelete(true)}><Trash2 size={15} /> Delete</button>
              </>
            )}
          </div>
        </div>
      </header>

      {tracksState === 'loading' && <div className="page-center page-center--inline"><div className="spinner" /></div>}
      {tracksState === 'error' && (
        <p className="notice notice--error">Could not load the songs. <button type="button" className="link-btn" onClick={() => setReloadKey(k => k + 1)}>Retry</button></p>
      )}
      {tracksState === 'ready' && !tracks.length && (
        <div className="empty-state empty-state--inline">
          <p className="text-muted">{isMine ? 'This playlist is empty. Use “Add to playlist” from any song’s ⋮ menu.' : 'This playlist is empty.'}</p>
          <Link to="/discover" className="btn btn-ghost">Find music</Link>
        </div>
      )}
      {tracks.length > 0 && (
        <section className="section">
          <div className="track-list">
            {tracks.map((t, i) => (
              <TrackRow key={t.id} track={t} list={tracks} showAlbum extraActions={extraActionsFor(t, i)} />
            ))}
          </div>
        </section>
      )}
      {missing > 0 && tracksState === 'ready' && (
        <p className="field-hint">{missing} song{missing === 1 ? ' is' : 's are'} no longer available and {missing === 1 ? 'was' : 'were'} skipped.</p>
      )}

      {editing && (
        <EditPlaylistModal
          playlist={playlist}
          onClose={() => setEditing(false)}
          onSave={async patch => {
            try { await playlistsApi.renamePlaylist(playlist.id, patch); toast.success('Playlist updated.') } catch (err) { toast.error(err.message); throw err }
          }}
        />
      )}
      {confirmDelete && (
        <ConfirmModal
          title="Delete playlist?"
          message={`“${playlist.name}” will be deleted. The songs themselves are not affected.`}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={async () => {
            try {
              await playlistsApi.deletePlaylist(playlist.id)
              toast.success('Playlist deleted.')
              navigate('/library', { replace: true })
            } catch (err) {
              toast.error(err.message || 'Could not delete the playlist.')
              setConfirmDelete(false)
            }
          }}
        />
      )}
    </div>
  )
}
