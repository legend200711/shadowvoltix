// ─────────────────────────────────────────────────────────────────────────────
// Station clock. The live schedule is computed from the time, so a device
// whose clock is clearly wrong would tune into the wrong song. The website's
// own server time (the Date header of a HEAD request to this page — no other
// service involved) is used as a reference. It only has 1-second precision,
// so the correction is applied only when the device is more than 2 s off;
// most devices keep network time and are left alone.
// ─────────────────────────────────────────────────────────────────────────────

const MAX_ROUND_TRIP_MS = 4000
const APPLY_ABOVE_MS = 2000

let offsetMs = 0
let state = 'idle' // idle | pending | done
let pending = null

export function stationNow() {
  return Date.now() + offsetMs
}

export function clockOffset() {
  return offsetMs
}

/** Measure the device clock against the website's clock (once per page load). */
export function syncClock() {
  if (state === 'done') return Promise.resolve(offsetMs)
  if (pending) return pending
  if (typeof fetch !== 'function' || typeof window === 'undefined') return Promise.resolve(offsetMs)
  state = 'pending'
  const url = String(window.location.href).split('#')[0]
  const t0 = Date.now()
  pending = fetch(url, { method: 'HEAD', cache: 'no-store', credentials: 'same-origin' })
    .then(res => {
      const t1 = Date.now()
      const header = res.headers && res.headers.get('date')
      const server = header ? Date.parse(header) : NaN
      state = 'done'
      if (!isFinite(server) || t1 - t0 > MAX_ROUND_TRIP_MS) return offsetMs
      // The header is truncated to the second: +500 ms is the expected middle.
      const estimate = server + 500 - (t0 + t1) / 2
      offsetMs = Math.abs(estimate) > APPLY_ABOVE_MS ? Math.round(estimate) : 0
      return offsetMs
    })
    .catch(() => { state = 'idle'; return offsetMs }) // offline: try again next time
    .then(v => { pending = null; return v })
  return pending
}
