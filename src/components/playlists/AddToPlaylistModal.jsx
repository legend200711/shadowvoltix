import { useState } from 'react'
import { X, Plus, ListMusic, Globe, Smartphone, Check } from 'lucide-react'
import { usePlaylists } from '../../contexts/PlaylistsContext'
import { useUI, useUIState } from '../../contexts/UIContext'
import { useToast } from '../../contexts/ToastContext'
import { PLAYLIST_NAME_MAX } from '../../config/constants'

export default function AddToPlaylistModal() {
  const { playlistTracks } = useUIState()
  const { closeAddToPlaylist } = useUI()
  const { playlists, createPlaylist, addTracks } = usePlaylists()
  const toast = useToast()
  const [creating, setCreating] = useState(playlists.length === 0)
  const [name, setName] = useState('')
  const [isPublic, setIsPublic] = useState(false)
  const [busy, setBusy] = useState(null)

  const tracks = playlistTracks || []
  const label = tracks.length === 1 ? `“${tracks[0].title}”` : `${tracks.length} songs`

  async function addTo(p) {
    setBusy(p.id)
    try {
      const added = await addTracks(p.id, tracks)
      toast.success(added > 0 ? `Added to ${p.name}` : `Already in ${p.name}`)
      closeAddToPlaylist()
    } catch (err) {
      toast.error(err.message || 'Could not update the playlist.')
      setBusy(null)
    }
  }

  async function handleCreate(e) {
    e.preventDefault()
    if (!name.trim()) { toast.error('Give your playlist a name.'); return }
    setBusy('new')
    try {
      const p = await createPlaylist({ name, isPublic, tracks })
      toast.success(`Created ${p.name}`)
      closeAddToPlaylist()
    } catch (err) {
      toast.error(err.message || 'Could not create the playlist.')
      setBusy(null)
    }
  }

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && closeAddToPlaylist()}>
      <div className="modal sheet" role="dialog" aria-modal="true" aria-label="Add to playlist">
        <div className="modal-header">
          <h3 className="sheet__title"><ListMusic size={16} /> Add to playlist</h3>
          <button className="btn btn-icon btn-ghost" onClick={closeAddToPlaylist} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="modal-body">
          <p className="sheet__subtitle">{label}</p>

          {creating ? (
            <form onSubmit={handleCreate} className="playlist-create">
              <div className="form-group">
                <label className="form-label" htmlFor="pl-name">Playlist name</label>
                <input id="pl-name" value={name} onChange={e => setName(e.target.value)} maxLength={PLAYLIST_NAME_MAX} placeholder="Late night drive" autoFocus />
              </div>
              <div className="visibility-toggle" role="radiogroup" aria-label="Who can see it">
                <button type="button" role="radio" aria-checked={!isPublic} className={`visibility-option ${!isPublic ? 'active' : ''}`} onClick={() => setIsPublic(false)}>
                  <Smartphone size={16} />
                  <span><strong>Private</strong><small>Saved on this device only</small></span>
                </button>
                <button type="button" role="radio" aria-checked={isPublic} className={`visibility-option ${isPublic ? 'active' : ''}`} onClick={() => setIsPublic(true)}>
                  <Globe size={16} />
                  <span><strong>Public</strong><small>On your profile · anyone can listen</small></span>
                </button>
              </div>
              <div className="sheet__actions">
                {playlists.length > 0 && <button type="button" className="btn btn-ghost" onClick={() => setCreating(false)}>Back</button>}
                <button type="submit" className="btn btn-primary" disabled={busy === 'new'}>
                  {busy === 'new' ? <span className="spinner spinner--sm" /> : <><Plus size={14} /> Create & add</>}
                </button>
              </div>
            </form>
          ) : (
            <>
              <button className="playlist-pick playlist-pick--new" onClick={() => setCreating(true)}>
                <span className="playlist-pick__icon"><Plus size={18} /></span>
                <span className="playlist-pick__name">New playlist</span>
              </button>
              {playlists.map(p => {
                const has = tracks.length === 1 && p.trackIds.includes(tracks[0].id)
                return (
                  <button key={p.id} className="playlist-pick" onClick={() => addTo(p)} disabled={!!busy}>
                    <span className="playlist-pick__icon">{p.isPublic ? <Globe size={16} /> : <Smartphone size={16} />}</span>
                    <span className="playlist-pick__name">
                      {p.name}
                      <small>{p.trackIds.length} song{p.trackIds.length === 1 ? '' : 's'} · {p.isPublic ? 'Public' : 'This device'}</small>
                    </span>
                    {busy === p.id ? <span className="spinner spinner--sm" /> : has ? <Check size={16} className="text-success" /> : null}
                  </button>
                )
              })}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
