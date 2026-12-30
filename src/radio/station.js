import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase/config'

// ─────────────────────────────────────────────────────────────────────────────
// The station document: appConfig/radio.
//
// It lives in the existing `appConfig` collection, which the existing
// Firestore rules already make readable by anyone and writable ONLY by the
// admin — so nobody but the admin can put a song on the air, even by going
// around this website. No rules, indexes or other Firebase settings change.
//
// The rotation stores a snapshot of each approved song (file URL, title,
// artist, artwork). The radio plays from that snapshot, so a submitter
// editing their post after approval cannot change what goes on air.
// ─────────────────────────────────────────────────────────────────────────────

export const STATION_COLLECTION = 'appConfig'
export const STATION_ID = 'radio'
export const STATION_DEFAULTS = { name: 'ShadowVoltix FM', freq: '88.7' }

const str = (v, max) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, max)

function normalizeEntry(e) {
  return {
    id: str(e.id, 64),
    url: str(e.url, 2048),
    title: str(e.title, 80) || 'Untitled',
    artist: str(e.artist, 100),
    album: str(e.album, 120),
    cover: str(e.cover, 2048),
    uid: str(e.uid, 128),
    d: Number(e.d) > 0 ? Number(e.d) : 0,
    at: Number(e.at) || 0,
  }
}

/** Always returns a complete station object (an empty one if the doc is missing). */
export function normalizeStation(data) {
  const d = data && typeof data === 'object' ? data : {}
  const name = str(d.name, 40).trim()
  const freq = str(d.freq, 8).trim()
  return {
    name: name || STATION_DEFAULTS.name,
    freq: freq || STATION_DEFAULTS.freq,
    epoch: Number(d.epoch) || 0,
    lead: typeof d.lead === 'string' && d.lead ? d.lead : null,
    shuffle: d.shuffle !== false,
    rotation: Array.isArray(d.rotation) ? d.rotation.filter(e => e && e.id && e.url).map(normalizeEntry) : [],
    declined: Array.isArray(d.declined)
      ? d.declined.filter(x => x && x.id).map(x => ({ id: str(x.id, 64), uid: str(x.uid, 128), at: Number(x.at) || 0 }))
      : [],
    history: Array.isArray(d.history)
      ? d.history.filter(h => h && h.id).slice(0, 10).map(h => ({ id: str(h.id, 64), title: str(h.title, 80), artist: str(h.artist, 100), at: Number(h.at) || 0 }))
      : [],
  }
}

/** Live updates of the station (one small document). Returns the unsubscribe function. */
export function subscribeStation(onData, onError) {
  return onSnapshot(
    doc(db, STATION_COLLECTION, STATION_ID),
    snap => {
      // Offline with nothing cached means "no answer yet", not "no station".
      if (!snap.exists() && snap.metadata && snap.metadata.fromCache) {
        if (onError) onError(Object.assign(new Error('station unreachable'), { code: 'unavailable' }))
        return
      }
      onData(normalizeStation(snap.exists() ? snap.data() : null))
    },
    err => { if (onError) onError(err) },
  )
}

/**
 * Review status of a submission:
 *   'on_air'   in the rotation (the admin-written station document)
 *   'declined' declined or taken off air
 *   'pending'  waiting for the admin
 */
export function submissionStatus(station, post) {
  if (!post) return 'pending'
  if (station && station.rotation.some(e => e.id === post.id)) return 'on_air'
  if ((station && station.declined.some(x => x.id === post.id)) || post.radioReview === 'declined') return 'declined'
  return 'pending'
}
