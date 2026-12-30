// ─────────────────────────────────────────────────────────────────────────────
// Live radio schedule — pure functions (no Firebase, no DOM), unit-tested.
//
// There is no streaming server. Every listener works out "what is on air right
// now" from the same station document and the clock, so everyone hears the
// same song at the same moment and tunes in mid-song, like a real station.
//
// Station document (appConfig/radio — public read, admin-only write under the
// existing Firestore rules):
//   rotation  songs on air, in the admin's order:
//             { id, url, title, artist, album, cover, uid, d (seconds), at }
//   epoch     ms timestamp where loop 0 of the current schedule starts
//   lead      id of the song that opens loop 0 (see rebase)
//   shuffle   true → each pass through the rotation uses a different order
//   history   a few songs played before the last schedule change
// ─────────────────────────────────────────────────────────────────────────────

export const MIN_SONG_SECONDS = 1
const HISTORY_MAX = 10

/** Songs that can be scheduled (a URL and a known length). */
export function onAir(station) {
  const list = station && Array.isArray(station.rotation) ? station.rotation : []
  return list.filter(e => e && e.id && e.url && Number(e.d) >= MIN_SONG_SECONDS)
}

export function totalSeconds(entries) {
  let t = 0
  for (let i = 0; i < entries.length; i++) t += Number(entries[i].d)
  return t
}

// ── deterministic shuffle (same order on every device) ──────────────────────
function hashString(str) {
  let h = 0x811c9dc5 // FNV-1a
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

function mulberry32(seed) {
  let a = seed >>> 0
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function seededShuffle(list, seedText) {
  const out = list.slice()
  const rand = mulberry32(hashString(String(seedText)))
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    const t = out[i]; out[i] = out[j]; out[j] = t
  }
  return out
}

// ── loop order ──────────────────────────────────────────────────────────────
function rotateToLead(entries, lead) {
  const i = lead ? entries.findIndex(e => e.id === lead) : -1
  return i > 0 ? entries.slice(i).concat(entries.slice(0, i)) : entries.slice()
}

function rawShuffledLoop(station, loop, entries) {
  const seed = `${Number(station.epoch) || 0}:${loop}`
  if (loop === 0 && station.lead) {
    const first = entries.find(e => e.id === station.lead)
    if (first) return [first].concat(seededShuffle(entries.filter(e => e !== first), seed))
  }
  return seededShuffle(entries, seed)
}

/**
 * Play order for one pass ("loop") through the rotation.
 * In shuffle mode every loop has its own order, and a song never plays twice
 * in a row across the boundary between two loops.
 */
export function loopOrder(station, loop, entries = onAir(station)) {
  if (!entries.length) return []
  if (!station.shuffle || entries.length === 1) return rotateToLead(entries, station.lead)
  if (entries.length === 2) return rawShuffledLoop(station, 0, entries) // simply alternates
  const order = rawShuffledLoop(station, loop, entries)
  if (loop > 0) {
    // Swapping the first two never changes a loop's last song (3+ songs),
    // so the previous loop's last song can be read without recursion.
    const prev = rawShuffledLoop(station, loop - 1, entries)
    if (order[0].id === prev[prev.length - 1].id) {
      const t = order[0]; order[0] = order[1]; order[1] = t
    }
  }
  return order
}

// ── where are we? ─────────────────────────────────────────────────────────────
/**
 * The song on air at `nowMs`, or null when nothing is on air.
 * → { entry, index, loop, offset (s into the song), startsAt, endsAt (ms) }
 */
export function locate(station, nowMs) {
  const entries = onAir(station)
  if (!entries.length) return null
  const total = totalSeconds(entries)
  const epoch = Number(station.epoch) || 0
  let elapsed = (nowMs - epoch) / 1000
  if (!isFinite(elapsed) || elapsed < 0) elapsed = 0 // device clock behind the schedule
  const loop = Math.floor(elapsed / total)
  let pos = elapsed - loop * total
  let start = loop * total
  const order = loopOrder(station, loop, entries)
  for (let i = 0; i < order.length; i++) {
    const d = Number(order[i].d)
    if (pos < d || i === order.length - 1) {
      const startsAt = epoch + start * 1000
      return { entry: order[i], index: i, loop, offset: Math.min(pos, d), startsAt, endsAt: startsAt + d * 1000 }
    }
    pos -= d
    start += d
  }
  return null
}

/** The next `count` songs after the one on air (never more than the other songs on air). */
export function upcoming(station, nowMs, count = 3) {
  const cur = locate(station, nowMs)
  if (!cur) return []
  const entries = onAir(station)
  const max = Math.min(count, entries.length - 1)
  const out = []
  let loop = cur.loop
  let index = cur.index
  let order = loopOrder(station, loop, entries)
  let t = cur.endsAt
  while (out.length < max) {
    index += 1
    if (index >= order.length) { loop += 1; index = 0; order = loopOrder(station, loop, entries) }
    const e = order[index]
    out.push({ entry: e, startsAt: t, endsAt: t + Number(e.d) * 1000 })
    t += Number(e.d) * 1000
  }
  return out
}

/** The song that follows the one on air (the same song again on a one-song station). */
export function nextAfter(station, cur) {
  if (!cur) return null
  const after = upcoming(station, cur.startsAt + 1, 1)[0]
  if (after) return after
  return { entry: cur.entry, startsAt: cur.endsAt, endsAt: cur.endsAt + Number(cur.entry.d) * 1000 }
}

/**
 * Songs played before the one on air, newest first. Falls back to the
 * station's saved history once the current schedule's start is reached.
 * → [{ id, title, artist, startsAt }]
 */
export function recent(station, nowMs, count = 3) {
  const cur = locate(station, nowMs)
  if (!cur) return []
  const entries = onAir(station)
  const out = []
  let loop = cur.loop
  let index = cur.index
  let order = loopOrder(station, loop, entries)
  let t = cur.startsAt
  while (out.length < count) {
    index -= 1
    if (index < 0) {
      if (loop === 0) break
      loop -= 1
      order = loopOrder(station, loop, entries)
      index = order.length - 1
    }
    const e = order[index]
    t -= Number(e.d) * 1000
    out.push({ id: e.id, title: e.title, artist: e.artist, startsAt: t })
  }
  if (out.length < count && Array.isArray(station.history)) {
    station.history.forEach(h => {
      if (out.length < count && h && h.id && Number(h.at) < cur.startsAt) {
        out.push({ id: h.id, title: h.title || '', artist: h.artist || '', startsAt: Number(h.at) })
      }
    })
  }
  return out
}

/**
 * New epoch / lead / history for a changed rotation, chosen so the change
 * never interrupts listeners: the song on air keeps playing at the same point
 * (it becomes the lead of the new loop 0). If that song was removed, the new
 * schedule starts immediately.
 */
export function rebase(oldStation, nextEntries, nowMs) {
  const cur = oldStation ? locate(oldStation, nowMs) : null
  const keep = !!(cur && nextEntries.some(e => e && e.id === cur.entry.id && e.url && Number(e.d) >= MIN_SONG_SECONDS))
  const played = cur ? recent(oldStation, nowMs, HISTORY_MAX) : []
  const history = played.map(r => ({ id: r.id, title: r.title || '', artist: r.artist || '', at: Math.round(r.startsAt) }))
  if (cur && !keep) history.unshift({ id: cur.entry.id, title: cur.entry.title || '', artist: cur.entry.artist || '', at: Math.round(cur.startsAt) })
  const trimmed = history.slice(0, HISTORY_MAX)
  if (keep) return { epoch: Math.round(nowMs - cur.offset * 1000), lead: cur.entry.id, history: trimmed }
  return { epoch: Math.round(nowMs), lead: null, history: trimmed }
}

/** 3:07 / 1:02:45 */
export function formatClock(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}
