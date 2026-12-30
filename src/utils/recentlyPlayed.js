// "Recently played" list kept on this device only (localStorage).
import { safeStorage } from './storage'
import { trackSnapshot } from './tracks'

const KEY = 'sv_recent_v1'
const MAX = 40

export function getRecentlyPlayed() {
  const list = safeStorage.getJSON(KEY, [])
  return Array.isArray(list) ? list.filter(t => t && t.id) : []
}

export function addRecentlyPlayed(track) {
  const snap = trackSnapshot(track)
  if (!snap) return
  const list = getRecentlyPlayed().filter(t => t.id !== snap.id)
  list.unshift({ ...snap, playedAt: Date.now() })
  safeStorage.setJSON(KEY, list.slice(0, MAX))
}

export function removeRecentlyPlayed(ids) {
  const drop = new Set(ids)
  safeStorage.setJSON(KEY, getRecentlyPlayed().filter(t => !drop.has(t.id)))
}

export function clearRecentlyPlayed() {
  safeStorage.remove(KEY)
}
