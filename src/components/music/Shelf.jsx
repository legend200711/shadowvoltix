import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'

// Horizontal, swipeable content row with a heading and optional "See all".
// Native overflow scrolling (scroll-snap) — no carousel JavaScript.
export default function Shelf({ title, icon, to, children, grid = false, className = '' }) {
  return (
    <section className={`shelf ${className}`}>
      <div className="shelf__head">
        <h2 className="shelf__title">{icon}<span>{title}</span></h2>
        {to && <Link to={to} className="shelf__more">See all <ChevronRight size={14} /></Link>}
      </div>
      <div className={grid ? 'shelf__grid' : 'shelf__row'}>{children}</div>
    </section>
  )
}
