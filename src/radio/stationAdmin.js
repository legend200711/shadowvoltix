import { addDoc, collection, doc, runTransaction, serverTimestamp, updateDoc } from 'firebase/firestore'
import { db } from '../firebase/config'
import { normalizeStation, STATION_COLLECTION, STATION_ID } from './station'
import { onAir, rebase } from './schedule'
import { stationNow } from './clock'
import { getArtistName } from '../utils/tracks'
import { MEDIA_BASE_URL } from '../config/constants'

// ─────────────────────────────────────────────────────────────────────────────
// Admin-only station changes (downloaded with the admin panel only).
// Firestore rules enforce that only the admin can write appConfig/radio;
// these helpers just keep the document consistent:
//   • every change runs in one transaction on the latest document,
//   • rotation changes are "rebased" so the song on air keeps playing,
//   • the document stays well below Firestore's 1 MiB limit.
// ─────────────────────────────────────────────────────────────────────────────

const MAX_DOC_CHARS = 900 * 1024
const MAX_DECLINED = 3000

export class StationFullError extends Error {
  constructor() {
    super('The station list is full. Take some songs off the air before adding more.')
    this.name = 'StationFullError'
  }
}

/** Is this file stored in the site's own storage bucket? (warning only) */
export function isStationMediaUrl(url) {
  try {
    return new URL(url).origin === new URL(MEDIA_BASE_URL).origin
  } catch {
    return false
  }
}

/** Snapshot of a post for the rotation. The radio never reads the post itself. */
export function entryFromPost(post, seconds) {
  return {
    id: String(post.id),
    url: String(post.audioURL || ''),
    title: String(post.title || 'Untitled').slice(0, 80),
    artist: String(getArtistName(post) || '').slice(0, 100),
    album: String(post.albumName || '').slice(0, 120),
    cover: String(post.coverURL || ''),
    uid: String(post.uid || ''),
    d: Math.round(Number(seconds) * 100) / 100,
    at: Date.now(),
  }
}

/**
 * Read a song's real length in this browser (also proves the file plays).
 * Files that report no length until fully read (some OGG/WebM) are handled
 * with the usual "seek to the end" trick.
 */
export function measureDuration(url, timeoutMs = 20000) {
  return new Promise((resolve, reject) => {
    const a = document.createElement('audio')
    let done = false
    let probing = false
    const finish = (value, err) => {
      if (done) return
      done = true
      clearTimeout(timer)
      ;['loadedmetadata', 'durationchange', 'error'].forEach(ev => a.removeEventListener(ev, on[ev]))
      try { a.removeAttribute('src'); a.load() } catch { /* ignore */ }
      if (err) reject(err)
      else resolve(value)
    }
    const check = () => {
      const d = a.duration
      if (isFinite(d) && d > 0) { finish(d); return true }
      return false
    }
    const on = {
      loadedmetadata: () => {
        if (check()) return
        if (!probing) { probing = true; try { a.currentTime = 1e7 } catch { /* ignore */ } }
      },
      durationchange: () => { if (probing) check() },
      error: () => finish(null, new Error('This file can’t be played in this browser, or it is missing.')),
    }
    const timer = setTimeout(() => finish(null, new Error('Timed out reading the song length.')), timeoutMs)
    Object.keys(on).forEach(ev => a.addEventListener(ev, on[ev]))
    a.preload = 'metadata'
    a.src = url
  })
}

async function mutateStation(change) {
  const ref = doc(db, STATION_COLLECTION, STATION_ID)
  return runTransaction(db, async tx => {
    const snap = await tx.get(ref)
    const current = normalizeStation(snap.exists() ? snap.data() : null)
    const patch = change(current)
    if (!patch) return current
    const next = { ...current, ...patch }
    if (patch.rotation !== undefined || patch.shuffle !== undefined) {
      Object.assign(next, rebase(current, onAir(next), stationNow()))
    }
    if (JSON.stringify(next).length > MAX_DOC_CHARS) throw new StationFullError()
    tx.set(ref, { ...next, updatedAt: serverTimestamp() })
    return next
  })
}

function log(admin, action, contentId, note) {
  return addDoc(collection(db, 'moderationLogs'), {
    moderatorUid: admin.uid,
    moderatorEmail: admin.email || '',
    action,
    contentId,
    note: note || '',
    timestamp: serverTimestamp(),
  }).catch(() => {})
}

function notify(post, admin, type, message, stationName) {
  if (!post.uid || post.uid === admin.uid) return Promise.resolve()
  return addDoc(collection(db, 'notifications'), {
    recipientUid: post.uid,
    type,
    fromUid: admin.uid,
    fromName: stationName || 'ShadowVoltix FM',
    message,
    audioId: post.id,
    audioTitle: post.title || '',
    read: false,
    createdAt: serverTimestamp(),
  }).catch(() => {})
}

/**
 * Put songs on the air. `durations` maps post id → measured seconds.
 * Returns the updated station.
 */
export async function approvePosts(posts, durations, admin) {
  const ids = new Set(posts.map(p => p.id))
  const station = await mutateStation(st => {
    const have = new Set(st.rotation.map(e => e.id))
    const add = posts.filter(p => !have.has(p.id) && Number(durations[p.id]) > 0).map(p => entryFromPost(p, durations[p.id]))
    const declined = st.declined.filter(x => !ids.has(x.id))
    if (!add.length && declined.length === st.declined.length) return null
    return add.length ? { rotation: st.rotation.concat(add), declined } : { declined }
  })
  await Promise.all(posts.map(p => Promise.all([
    updateDoc(doc(db, 'audioPosts', p.id), { hidden: false, radioReview: 'approved' }).catch(() => {}),
    notify(p, admin, 'radio_approved', 'is now on air', station.name),
    log(admin, 'radio_approve', p.id, p.title),
  ])))
  return station
}

/** Decline a submission, or take an approved song off the air. */
export async function declinePost(post, admin, { notifySubmitter = true, wasOnAir = false } = {}) {
  const station = await mutateStation(st => {
    const inRotation = st.rotation.some(e => e.id === post.id)
    const declined = [{ id: String(post.id), uid: String(post.uid || ''), at: Date.now() }]
      .concat(st.declined.filter(x => x.id !== post.id))
      .slice(0, MAX_DECLINED)
    return inRotation ? { rotation: st.rotation.filter(e => e.id !== post.id), declined } : { declined }
  })
  await Promise.all([
    updateDoc(doc(db, 'audioPosts', post.id), { hidden: true, radioReview: 'declined' }).catch(() => {}),
    notifySubmitter
      ? notify(post, admin, 'radio_declined', wasOnAir ? 'was taken off the air' : 'was not added to the radio', station.name)
      : Promise.resolve(),
    log(admin, wasOnAir ? 'radio_off_air' : 'radio_decline', post.id, post.title),
  ])
  return station
}

/** Forget deleted posts everywhere in the station (no notification). */
export async function forgetPosts(postIds) {
  const gone = new Set((postIds || []).map(String))
  if (!gone.size) return null
  return mutateStation(st => {
    const rotation = st.rotation.filter(e => !gone.has(e.id))
    const declined = st.declined.filter(x => !gone.has(x.id))
    if (rotation.length === st.rotation.length && declined.length === st.declined.length) return null
    const patch = { declined }
    if (rotation.length !== st.rotation.length) patch.rotation = rotation
    return patch
  })
}

export function forgetPost(postId) {
  return forgetPosts([postId])
}

/**
 * A moderator hid this song: take it off the air and keep it out of the
 * review queue. (The caller updates and logs the post itself.)
 */
export async function keepOffAir(post) {
  return mutateStation(st => {
    const inRotation = st.rotation.some(e => e.id === post.id)
    const alreadyDeclined = st.declined.some(x => x.id === post.id)
    if (!inRotation && alreadyDeclined) return null
    const declined = alreadyDeclined ? st.declined
      : [{ id: String(post.id), uid: String(post.uid || ''), at: Date.now() }].concat(st.declined).slice(0, MAX_DECLINED)
    return inRotation ? { rotation: st.rotation.filter(e => e.id !== post.id), declined } : { declined }
  })
}

/** Move a song one place up (-1) or down (+1) in the on-air order. */
export async function moveOnAir(postId, dir) {
  return mutateStation(st => {
    const list = st.rotation.slice()
    const i = list.findIndex(e => e.id === postId)
    const j = i + dir
    if (i < 0 || j < 0 || j >= list.length) return null
    const t = list[i]; list[i] = list[j]; list[j] = t
    return { rotation: list }
  })
}

export async function setShuffle(on) {
  return mutateStation(st => (st.shuffle === !!on ? null : { shuffle: !!on }))
}

export async function setStationInfo({ name, freq }) {
  return mutateStation(() => ({
    name: String(name || '').trim().slice(0, 40),
    freq: String(freq || '').trim().slice(0, 8),
  }))
}
