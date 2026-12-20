import { useEffect, useState } from 'react'
import { X, Plus, Check, ListMusic } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useToast } from '../../contexts/ToastContext'
import { getPlaylists, createPlaylist, addTrackToPlaylist, isUserPlaylist } from '../../utils/playlists'
import AuthModal from '../auth/AuthModal'

export default function AddToPlaylistModal({ post, onClose }) {
  const { user } = useAuth()
  const toast = useToast()
  const [playlists, setPlaylists] = useState(null)
  const [newName, setNewName] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!user) return
    getPlaylists(user.uid).then(r => setPlaylists(r.playlists.filter(isUserPlaylist))).catch(() => setPlaylists([]))
  }, [user])

  // Saving playlists genuinely needs an account — guests get the sign-in modal.
  if (!user) return <AuthModal onClose={onClose} />

  async function add(pl) {
    if (busy) return
    setBusy(true)
    try {
      const next = await addTrackToPlaylist(user.uid, pl.id, post.id)
      setPlaylists(next.filter(isUserPlaylist))
      toast.success(`Added to "${pl.name}"`)
      onClose()
    } catch (e) {
      toast.error(e.message || 'Could not add to playlist.')
    } finally { setBusy(false) }
  }

  async function create(e) {
    e.preventDefault()
    if (!newName.trim() || busy) return
    setBusy(true)
    try {
      const list = await createPlaylist(user.uid, { name: newName })
      const created = list[list.length - 1]
      const next = await addTrackToPlaylist(user.uid, created.id, post.id)
      setPlaylists(next.filter(isUserPlaylist))
      toast.success(`Created "${created.name}" and added the song`)
      onClose()
    } catch (err) {
      toast.error(err.message || 'Could not create playlist.')
    } finally { setBusy(false) }
  }

  return (
    <div className="modal-overlay center" onClick={e => { e.stopPropagation(); if (e.target === e.currentTarget) onClose() }}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">Add to playlist</h3>
          <button className="btn btn-icon btn-ghost" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="modal-body">
          <p className="text-muted" style={{ fontSize: '0.8rem', marginBottom: '0.75rem' }} >“{post.title}”</p>
          {playlists === null ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: '1rem' }}><div className="spinner" /></div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginBottom: '1rem' }}>
              {playlists.length === 0 && <p className="text-muted" style={{ fontSize: '0.82rem' }}>No playlists yet — create one below.</p>}
              {playlists.map(pl => {
                const has = pl.trackIds?.includes(post.id)
                return (
                  <button key={pl.id} className="list-button" disabled={busy || has} onClick={() => add(pl)}>
                    <ListMusic size={16} />
                    <span className="truncate" style={{ flex: 1, textAlign: 'left' }}>{pl.name}</span>
                    <span className="text-muted" style={{ fontSize: '0.72rem' }}>{pl.trackIds?.length || 0}</span>
                    {has && <Check size={15} style={{ color: 'var(--success)' }} />}
                  </button>
                )
              })}
            </div>
          )}
          <form onSubmit={create} style={{ display: 'flex', gap: '0.5rem' }}>
            <input type="text" value={newName} onChange={e => setNewName(e.target.value)} placeholder="New playlist name" maxLength={60} aria-label="New playlist name" />
            <button className="btn btn-primary" type="submit" disabled={busy || !newName.trim()}><Plus size={16} /></button>
          </form>
        </div>
      </div>
    </div>
  )
}
