// ShadowVoltix custom navigation icons — hand-drawn 24×24 line icons in the
// Reaper style (gothic arch home, hooded profile, lightning upload…).
// currentColor strokes, so they inherit colour and the CSS glow on active items.
const base = {
  width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
  strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, focusable: 'false',
}

function Icon({ size, children, className = '', ...rest }) {
  return <svg {...base} width={size || 22} height={size || 22} className={`sv-icon ${className}`} {...rest}>{children}</svg>
}

export const IconHome = p => <Icon {...p}><path d="M3.5 11.5 12 3.8l8.5 7.7" /><path d="M6 10v10h4.2v-5a1.8 1.8 0 0 1 3.6 0v5H18V10" /></Icon>
export const IconDiscover = p => <Icon {...p}><circle cx="12" cy="12" r="8.8" /><path d="M15.8 8.2 13.3 13.3 8.2 15.8 10.7 10.7Z" /><path d="M12 2.2v1.6M12 20.2v1.6M2.2 12h1.6M20.2 12h1.6" opacity=".6" /></Icon>
export const IconLibrary = p => <Icon {...p}><path d="M4.5 4v16M8.8 4v16" /><path d="m13 4.6 2.4-.6 4.1 15.4-2.4.6Z" /></Icon>
export const IconAlbums = p => <Icon {...p}><circle cx="12" cy="12" r="8.8" /><circle cx="12" cy="12" r="2.6" /><path d="M12 6.2a5.8 5.8 0 0 1 5.8 5.8" opacity=".7" /></Icon>
export const IconArtists = p => <Icon {...p}><rect x="9" y="2.8" width="6" height="10.4" rx="3" /><path d="M5.8 10.8a6.2 6.2 0 0 0 12.4 0M12 17v4M8.8 21h6.4" /></Icon>
export const IconPlaylists = p => <Icon {...p}><path d="M3.8 6h11M3.8 10.8h11M3.8 15.6h6.4" /><circle cx="16.6" cy="17.4" r="2.6" /><path d="M19.2 17.4V8.2l2-.9" /></Icon>
export const IconUpload = p => <Icon {...p}><path d="M13.2 2.5 5.6 13.2h5.6l-1 8.3 7.7-10.8h-5.7Z" /></Icon>
export const IconFavorites = p => <Icon {...p}><path d="m12 3.4 2.6 5.3 5.9.9-4.3 4.1 1 5.9L12 16.8l-5.2 2.8 1-5.9-4.3-4.1 5.9-.9Z" /></Icon>
export const IconProfile = p => <Icon {...p}><path d="M12 2.8c-4.1 0-7.2 3.6-7.2 8.6V21h14.4v-9.6c0-5-3.1-8.6-7.2-8.6Z" /><path d="M12 7.6c-2.1 0-3.4 1.8-3.4 4s1.4 4.4 3.4 4.4 3.4-2.2 3.4-4.4-1.3-4-3.4-4Z" /><path d="M10.6 11.6h.01M13.4 11.6h.01" strokeWidth="2.4" /></Icon>
export const IconSettings = p => <Icon {...p}><path d="M4 6.5h9M17 6.5h3M4 12h3M11 12h9M4 17.5h11M19 17.5h1" /><circle cx="15" cy="6.5" r="2" /><circle cx="9" cy="12" r="2" /><circle cx="17" cy="17.5" r="2" /></Icon>
export const IconOwner = p => <Icon {...p}><path d="M12 2.8 4.5 5.6v6c0 4.6 3.2 8.2 7.5 9.6 4.3-1.4 7.5-5 7.5-9.6v-6Z" /><path d="m12.8 7.4-2.9 4.4h2.4l-.6 3.8 2.9-4.4h-2.4Z" /></Icon>
export const IconSignIn = p => <Icon {...p}><path d="M14 3.5h4.5A1.5 1.5 0 0 1 20 5v14a1.5 1.5 0 0 1-1.5 1.5H14" /><path d="M3.8 12h10.4M10.5 8.2 14.2 12l-3.7 3.8" /></Icon>
export const IconMenu = p => <Icon {...p}><path d="M3.8 6.5h16.4M3.8 12h11M3.8 17.5h16.4" /></Icon>
export const IconClose = p => <Icon {...p}><path d="M6 6l12 12M18 6 6 18" /></Icon>

/** Brand mark: a hood with two glowing eyes and a lightning slash. */
export function BrandMark({ size = 30 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false" className="brand-mark">
      <defs>
        <linearGradient id="bm-hood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1b3f86" />
          <stop offset="1" stopColor="#050a18" />
        </linearGradient>
      </defs>
      <path d="M16 2.5C9.6 2.5 5.2 8 5.2 15.2V29.5h21.6V15.2C26.8 8 22.4 2.5 16 2.5Z" fill="url(#bm-hood)" stroke="#2ea8ff" strokeWidth="1.2" />
      <path d="M16 8.6c-3.4 0-5.5 2.8-5.5 6.2s2.3 7 5.5 7 5.5-3.6 5.5-7-2.1-6.2-5.5-6.2Z" fill="#010308" />
      <path d="M12.6 15.2c.8-1 2.2-1.1 3-.3-.8 1-2.2 1.1-3 .3ZM19.4 15.2c-.8-1-2.2-1.1-3-.3.8 1 2.2 1.1 3 .3Z" fill="#8fdcff" />
      <path d="m21.5 1.5-3.6 6h2.6l-2 5" fill="none" stroke="#7fd4ff" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
