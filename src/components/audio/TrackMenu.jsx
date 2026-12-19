import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { MoreHorizontal, ListPlus, ListEnd, Share2, Disc3, User, ListMusic, Trash2 } from 'lucide-react'
import { usePlayer } from '../../contexts/PlayerContext'
import { useToast } from '../../contexts/ToastContext'
import { postToTrack, shareLink, albumPath, artistLinkFor } from '../../utils/tracks'
import AddToPlaylistModal from './AddToPlaylistModal'

// "⋯" menu with queue / playlist / share actions for a single song.
// Works for guests (queue + share); playlist saving prompts sign-in.
export default function TrackMenu({ post, extraItems = [], onRemove, removeLabel = 'Remove' }) {
  const [open, setOpen] = useState(false)
  const [showPlaylist, setShowPlaylist] = useState(false)
  const { playNext, addToQueue } = usePlayer()
  const toast = useToast()
  const navigate = useNavigate()

  const item = (icon, label, fn, danger) => (
    <button
      key={label}
      className={`menu-item ${danger ? 'danger' : ''}`}
      onClick={e => { e.stopPropagation(); setOpen(false); fn() }}
    >
      {icon} {label}
    </button>
  )

  return (
    <div style={{ position: 'relative', flexShrink: 0 }}>
      <button
        className="btn btn-icon btn-ghost"
        style={{ width: 34, height: 34, color: 'var(--text-secondary)' }}
        onClick={e => { e.stopPropagation(); setOpen(o => !o) }}
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <MoreHorizontal size={18} />
      </button>
      {open && (
        <>
          <div className="menu-backdrop" onClick={e => { e.stopPropagation(); setOpen(false) }} />
          <div className="menu-popover" role="menu">
            {item(<ListPlus size={15} />, 'Play next', () => {
              toast.success(playNext(postToTrack(post)) ? 'Playing next' : 'Already playing')
            })}
            {item(<ListEnd size={15} />, 'Add to queue', () => {
              toast.success(addToQueue(postToTrack(post)) ? 'Added to queue' : 'Already in queue')
            })}
            {item(<ListMusic size={15} />, 'Add to playlist…', () => setShowPlaylist(true))}
            {post.albumId && item(<Disc3 size={15} />, 'Go to album', () => navigate(albumPath(post.albumId)))}
            {artistLinkFor(post) && item(<User size={15} />, 'Go to artist', () => navigate(artistLinkFor(post)))}
            {item(<Share2 size={15} />, 'Share', () => shareLink({ title: post.title, path: `/play/${post.id}` }, toast))}
            {extraItems.map(x => item(x.icon, x.label, x.onClick, x.danger))}
            {onRemove && item(<Trash2 size={15} />, removeLabel, onRemove, true)}
          </div>
        </>
      )}
      {showPlaylist && <AddToPlaylistModal post={post} onClose={() => setShowPlaylist(false)} />}
    </div>
  )
}
