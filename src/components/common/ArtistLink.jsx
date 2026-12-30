import { Link } from 'react-router-dom'

/** Link to an artist page: /artist/:uid, optionally focused on one credited name. */
export function artistPath(uid, name) {
  if (!uid) return '/discover'
  return name ? `/artist/${uid}?name=${encodeURIComponent(name)}` : `/artist/${uid}`
}

export default function ArtistLink({ uid, name, className = '', children, onClick, title }) {
  const label = children || name
  if (!uid) return <span className={className}>{label}</span>
  return (
    <Link
      to={artistPath(uid, name)}
      className={`artist-link ${className}`}
      title={title || (name ? `View ${name}` : undefined)}
      onClick={e => {
        e.stopPropagation()
        if (onClick) onClick(e)
      }}
    >
      {label}
    </Link>
  )
}
