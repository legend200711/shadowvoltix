import { Link } from 'react-router-dom'
import { artistOf, artistLinkFor } from '../../utils/tracks'

// Clickable artist name used everywhere in the library.
export default function ArtistLink({ post, name, to, className = 'artist-link', style, onClick }) {
  const label = name || artistOf(post)
  const href = to || artistLinkFor(post)
  if (!label) return null
  if (!href) return <span className={className} style={style}>{label}</span>
  return (
    <Link
      to={href}
      className={className}
      style={style}
      onClick={e => { e.stopPropagation(); onClick?.(e) }}
    >
      {label}
    </Link>
  )
}
