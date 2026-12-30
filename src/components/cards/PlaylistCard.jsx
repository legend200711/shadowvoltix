import { memo } from 'react'
import { Link } from 'react-router-dom'
import { ListMusic, Lock } from 'lucide-react'
import Artwork from '../common/Artwork'

/** Playlist tile. Public playlists link to /playlist/:uid/:id, device ones to /playlist/local/:id. */
function PlaylistCard({ playlist, ownerUid, ownerName, local = false }) {
  const count = (playlist.trackIds || []).length
  const to = local ? `/playlist/local/${playlist.id}` : `/playlist/${ownerUid}/${playlist.id}`
  return (
    <div className="media-card">
      <div className="media-card__media">
        <Link to={to} className="media-card__link" aria-label={`Open playlist ${playlist.name}`}>
          <Artwork src={playlist.coverURL} alt="" className="media-card__art" icon={ListMusic} />
        </Link>
      </div>
      <div className="media-card__body">
        <Link to={to} className="media-card__title truncate">{playlist.name}</Link>
        <p className="media-card__sub truncate">
          {local && <><Lock size={11} aria-hidden="true" /> This device · </>}
          {ownerName ? `${ownerName} · ` : ''}{count} song{count === 1 ? '' : 's'}
        </p>
      </div>
    </div>
  )
}

export default memo(PlaylistCard)
