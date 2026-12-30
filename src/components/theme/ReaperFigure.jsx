// Original hooded-reaper illustration (inline SVG — no image download, sharp at
// any size, ~3 KB). Glowing electric-blue eyes; a scythe over the shoulder.
// Decorative only: aria-hidden, never interactive.
export default function ReaperFigure({ className = '' }) {
  return (
    <svg className={className} viewBox="0 0 600 820" aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMax meet">
      <defs>
        <linearGradient id="rp-cloak" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0d1c3d" />
          <stop offset="0.45" stopColor="#060d20" />
          <stop offset="1" stopColor="#010205" />
        </linearGradient>
        <radialGradient id="rp-void" cx="0.5" cy="0.45" r="0.6">
          <stop offset="0" stopColor="#000" />
          <stop offset="0.8" stopColor="#01030a" />
          <stop offset="1" stopColor="#050c1f" />
        </radialGradient>
        <radialGradient id="rp-eye" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#e6f7ff" />
          <stop offset="0.35" stopColor="#5cc8ff" />
          <stop offset="1" stopColor="#1a7dff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="rp-blade" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3a5f99" />
          <stop offset="0.5" stopColor="#13233f" />
          <stop offset="1" stopColor="#060b16" />
        </linearGradient>
        <linearGradient id="rp-rim" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4fb4ff" stopOpacity="0.75" />
          <stop offset="0.6" stopColor="#2a6cff" stopOpacity="0.25" />
          <stop offset="1" stopColor="#2a6cff" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Scythe staff + blade (behind the cloak) */}
      <path d="M498 820 L540 118" stroke="#0c1730" strokeWidth="14" strokeLinecap="round" />
      <path d="M498 820 L540 118" stroke="url(#rp-rim)" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
      <path className="rp-blade" d="M545 112 C450 30 270 18 112 92 C150 86 190 84 228 86 C340 92 450 128 532 186 Z" fill="url(#rp-blade)" />
      <path d="M112 92 C270 18 450 30 545 112" fill="none" stroke="#7fd0ff" strokeWidth="2.5" opacity="0.8" className="rp-edge" />

      {/* Cloak */}
      <path
        d="M300 58 C214 58 156 128 146 228 C138 312 118 378 88 448 C56 524 34 628 14 820 L586 820 C566 628 544 524 512 448 C482 378 462 312 454 228 C444 128 386 58 300 58 Z"
        fill="url(#rp-cloak)"
      />
      {/* Rim light along the hood and shoulders */}
      <path
        d="M146 228 C156 128 214 58 300 58 C386 58 444 128 454 228 C462 312 482 378 512 448"
        fill="none" stroke="url(#rp-rim)" strokeWidth="3"
      />
      <path d="M146 228 C138 312 118 378 88 448" fill="none" stroke="url(#rp-rim)" strokeWidth="2" opacity="0.6" />

      {/* Cloak folds */}
      <g fill="none" stroke="#1d3c78" strokeWidth="2" opacity="0.45">
        <path d="M220 420 C200 560 180 680 168 820" />
        <path d="M300 430 C302 580 296 700 300 820" />
        <path d="M380 420 C400 560 420 680 432 820" />
        <path d="M250 405 C236 470 232 520 236 580" opacity="0.6" />
        <path d="M352 405 C366 470 370 520 366 580" opacity="0.6" />
      </g>

      {/* Hood opening */}
      <path
        d="M300 140 C242 140 204 196 200 262 C196 334 236 392 300 404 C364 392 404 334 400 262 C396 196 358 140 300 140 Z"
        fill="url(#rp-void)"
      />
      <path d="M200 262 C204 196 242 140 300 140 C358 140 396 196 400 262" fill="none" stroke="#0f2552" strokeWidth="6" opacity="0.9" />

      {/* Skeletal hand gripping the staff */}
      <g fill="#0a1426" stroke="#2b5fb3" strokeWidth="1.2" opacity="0.9">
        <path d="M500 520 C512 506 532 504 540 514 L536 548 C526 556 508 554 500 544 Z" />
        <path d="M506 528 L534 524 M506 538 L534 535" fill="none" />
      </g>

      {/* Eyes */}
      <g className="rp-eyes">
        <circle cx="262" cy="282" r="42" fill="url(#rp-eye)" opacity="0.55" />
        <circle cx="338" cy="282" r="42" fill="url(#rp-eye)" opacity="0.55" />
        <path d="M244 282 C252 270 272 268 282 278 C272 290 254 292 244 282 Z" fill="#9fe2ff" />
        <path d="M356 282 C348 270 328 268 318 278 C328 290 346 292 356 282 Z" fill="#9fe2ff" />
        <circle cx="264" cy="280" r="4" fill="#ffffff" />
        <circle cx="336" cy="280" r="4" fill="#ffffff" />
      </g>
    </svg>
  )
}
