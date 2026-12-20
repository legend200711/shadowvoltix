// Recently played — stored on this device only (localStorage), written by the
// player whenever a track starts playing. No account or server needed.
import { useEffect, useState } from 'react'
import { onCatalogChange } from './catalogEvents'

const KEY_RECENT = 'sv_recent'
const RECENT_MAX = 30
const RECENT_EVENT = 'sv:recent-changed'

function readJSON(key, fallback) {
  try { const v = JSON.parse(localStorage.getItem(key)); return Array.isArray(v) ? v : fallback } catch { return fallback }
}
function writeJSON(key, v) {
  try { localStorage.setItem(key, JSON.stringify(v)) } catch { /* ignore */ }
}

/** Called by the player whenever a new track starts. */
export function recordRecentlyPlayed(track) {
  if (!track?.id) return
  const keep = ['id', 'title', 'artistName', 'artistLink', 'creatorName', 'uid', 'photoURL', 'coverURL', 'audioURL', 'albumId', 'albumName', 'duration']
  const slim = Object.fromEntries(keep.map(k => [k, track[k] ?? null]))
  const list = [slim, ...readJSON(KEY_RECENT, []).filter(t => t && t.id !== track.id)].slice(0, RECENT_MAX)
  writeJSON(KEY_RECENT, list)
  try { window.dispatchEvent(new Event(RECENT_EVENT)) } catch { /* ignore */ }
}

export function useRecentlyPlayed() {
  const [list, setList] = useState(() => readJSON(KEY_RECENT, []))
  useEffect(() => {
    const sync = () => setList(readJSON(KEY_RECENT, []))
    window.addEventListener(RECENT_EVENT, sync)
    window.addEventListener('storage', sync)
    const off = onCatalogChange(({ type, ids }) => {
      if (type !== 'deleted' || !ids?.length) return
      const gone = new Set(ids)
      const next = readJSON(KEY_RECENT, []).filter(t => !gone.has(t.id))
      writeJSON(KEY_RECENT, next)
      setList(next)
    })
    return () => { window.removeEventListener(RECENT_EVENT, sync); window.removeEventListener('storage', sync); off() }
  }, [])
  return list
}

