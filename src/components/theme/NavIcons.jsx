// ShadowVoltix brand mark in the Reaper style: a hood with two glowing eyes and
// a lightning slash. (The other Reaper navigation icons went with the pages
// they belonged to.)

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
