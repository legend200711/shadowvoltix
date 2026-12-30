import { lazy, Suspense, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  EllipsisVertical, ListPlus, ListEnd, ListMusic, Disc3, MicVocal, Share2,
  Pencil, Trash2, Flag, X,
} from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { usePlayerActions } from '../../contexts/PlayerContext'
import { useUI } from '../../contexts/UIContext'
import { useToast } from '../../contexts/ToastContext'
import { getArtistName } from '../../utils/tracks'
import { shareUrls, shareWithToast } from '../../utils/share'
import { deleteAudioPost } from '../../utils/deleteAudioPost'
import { artistPath } from '../common/ArtistLink'
import ConfirmModal from '../ui/ConfirmModal'
import ReportModal from '../ui/ReportModal'

const EditTrackModal = lazy(() => import('./EditTrackModal'))

/**
 * "⋮" button that opens an action sheet for a track.
 * Works for guests (queue, share, go to artist/album); sign-in is only asked
 * for actions that need an account.
 * `inline`: also show Edit / Delete (owner, admin) and Report as visible
 * buttons next to the menu (used on the song page, as before the upgrade).
 */
export default function TrackMenu({ track, onDeleted, onUpdated, extraActions = [], className = '', iconSize = 16, inline = false }) {
  const { user, isOwner } = useAuth()
  const { addToQueue, playNext, loadTrack, getCurrentTrack } = usePlayerActions()
  const { openAuth, openAddToPlaylist } = useUI()
  const toast = useToast()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [sheet, setSheet] = useState(null) // 'edit' | 'delete' | 'report'
  const [deleting, setDeleting] = useState(false)

  if (!track) return null
  const mine = !!user && user.uid === track.uid
  const canManage = mine || isOwner
  const artist = getArtistName(track)

  const close = () => setOpen(false)
  const run = fn => () => { close(); fn() }

  const actions = [
    { key: 'next', icon: ListPlus, label: 'Play next', onClick: run(() => { playNext(track); toast.info('Playing next') }) },
    { key: 'queue', icon: ListEnd, label: 'Add to queue', onClick: run(() => { addToQueue(track); toast.info('Added to queue') }) },
    {
      key: 'playlist', icon: ListMusic, label: 'Add to playlist',
      onClick: run(() => (user ? openAddToPlaylist(track) : openAuth('Sign in to save songs to your playlists.'))),
    },
    track.albumId && { key: 'album', icon: Disc3, label: 'Go to album', onClick: run(() => navigate(`/album/${track.albumId}`)) },
    track.uid && { key: 'artist', icon: MicVocal, label: artist ? `Go to ${artist}` : 'Go to artist', onClick: run(() => navigate(artistPath(track.uid, artist))) },
    {
      key: 'share', icon: Share2, label: 'Share',
      onClick: run(() => shareWithToast(toast, { title: track.title, text: artist ? `${track.title} — ${artist}` : track.title, url: shareUrls.track(track.id) })),
    },
    ...extraActions.map(a => ({ ...a, onClick: run(a.onClick) })),
    mine && { key: 'edit', icon: Pencil, label: 'Edit details', onClick: run(() => setSheet('edit')) },
    canManage && { key: 'delete', icon: Trash2, label: 'Delete', danger: true, onClick: run(() => setSheet('delete')) },
    user && !mine && { key: 'report', icon: Flag, label: 'Report', onClick: run(() => setSheet('report')) },
  ].filter(Boolean)

  async function handleDelete() {
    setDeleting(true)
    await deleteAudioPost(track, {
      onSuccess: () => {
        toast.success('Deleted.')
        setDeleting(false)
        setSheet(null)
        const current = getCurrentTrack()
        if (current && current.id === track.id) loadTrack(null)
        if (onDeleted) onDeleted(track)
      },
      onError: msg => {
        toast.error(msg)
        setDeleting(false)
        setSheet(null)
      },
    })
  }

  return (
    <>
      {inline && mine && (
        <button className="btn" onClick={() => setSheet('edit')}><Pencil size={15} /> Edit</button>
      )}
      {inline && canManage && (
        <button className="btn is-danger" onClick={() => setSheet('delete')}><Trash2 size={15} /> Delete</button>
      )}
      {inline && user && !mine && (
        <button className="btn" onClick={() => setSheet('report')}><Flag size={15} /> Report</button>
      )}
      <button
        className={`btn btn-icon btn-ghost track-menu-btn ${className}`}
        onClick={e => { e.stopPropagation(); setOpen(true) }}
        aria-label={`More options for ${track.title}`}
        aria-haspopup="dialog"
      >
        <EllipsisVertical size={iconSize} />
      </button>

      {open && (
        <div className="modal-overlay" onClick={e => { e.stopPropagation(); if (e.target === e.currentTarget) close() }}>
          <div className="modal sheet action-sheet" role="dialog" aria-modal="true" aria-label={`Options for ${track.title}`}>
            <div className="action-sheet__head">
              <div className="action-sheet__info">
                <div className="action-sheet__title truncate">{track.title}</div>
                {artist && <div className="action-sheet__artist truncate">{artist}</div>}
              </div>
              <button className="btn btn-icon btn-ghost" onClick={close} aria-label="Close"><X size={18} /></button>
            </div>
            <div className="action-sheet__list">
              {actions.map(a => {
                const Icon = a.icon
                return (
                  <button key={a.key} className={`action-sheet__item ${a.danger ? 'is-danger' : ''}`} onClick={a.onClick}>
                    <Icon size={18} /> <span>{a.label}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {sheet === 'edit' && (
        <Suspense fallback={null}>
          <EditTrackModal
            track={track}
            onClose={() => setSheet(null)}
            onSaved={updated => { setSheet(null); if (onUpdated) onUpdated(updated) }}
          />
        </Suspense>
      )}

      {sheet === 'delete' && (
        <ConfirmModal
          title="Delete song"
          message={`Delete “${track.title}”? This permanently removes the audio file and cannot be undone.`}
          confirmLabel="Delete"
          loading={deleting}
          onConfirm={handleDelete}
          onCancel={() => setSheet(null)}
        />
      )}

      {sheet === 'report' && (
        <ReportModal target={{ type: 'audio', id: track.id, reportedUid: track.uid, audioId: track.id }} onClose={() => setSheet(null)} />
      )}
    </>
  )
}
