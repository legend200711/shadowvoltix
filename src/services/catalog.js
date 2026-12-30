// Read-only queries with a small in-memory cache.
//
// Every query here is served by an index that ALREADY exists
// (firestore.indexes.json is untouched) or by Firestore's automatic
// single-field indexes:
//   creator       uid ==, hidden ==, orderBy createdAt desc  → composite (uid, hidden, createdAt)
//   by id         documentId() in [...]                      → single-field

import { collection, query, where, orderBy, limit, getDocs, documentId } from 'firebase/firestore'
import { db } from '../firebase/config'
import { uniqueById } from '../utils/tracks'

const TTL = 3 * 60 * 1000
const cache = new Map()

function cached(key, loader, ttl = TTL) {
  const now = Date.now()
  const hit = cache.get(key)
  if (hit && now - hit.at < ttl) return hit.promise
  const promise = loader().catch(err => {
    cache.delete(key)
    throw err
  })
  cache.set(key, { at: now, promise })
  return promise
}

/** Drop cached results (all, or those whose key starts with prefix). */
export function invalidateCatalog(prefix) {
  if (!prefix) { cache.clear(); return }
  for (const key of Array.from(cache.keys())) if (key.startsWith(prefix)) cache.delete(key)
}

export function withTimeout(promise, ms = 15000, message = 'The request timed out. Check your connection and try again.') {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(message)
      err.code = 'timeout'
      reject(err)
    }, ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

const postsCol = () => collection(db, 'audioPosts')
const mapDocs = snap => snap.docs.map(d => ({ id: d.id, ...d.data() }))
const visible = list => list.filter(p => p && p.hidden !== true)

/** A creator's uploads, newest first. includeHidden adds hidden posts (pending submissions; owner view). */
export function fetchCreatorPosts(uid, { size = 100, includeHidden = false } = {}) {
  return cached(`creator:${uid}:${size}:${includeHidden ? 1 : 0}`, async () => {
    const reqs = [getDocs(query(postsCol(), where('uid', '==', uid), where('hidden', '==', false), orderBy('createdAt', 'desc'), limit(size)))]
    if (includeHidden) reqs.push(getDocs(query(postsCol(), where('uid', '==', uid), where('hidden', '==', true), orderBy('createdAt', 'desc'), limit(size))))
    const snaps = await withTimeout(Promise.all(reqs))
    return uniqueById(snaps.flatMap(mapDocs))
  }, 60 * 1000)
}

/**
 * Fetch posts by id (≤30 per request), skipping deleted ones and — unless
 * includeHidden (station admin) — hidden ones. Keeps input order.
 */
export async function fetchPostsByIds(ids, { includeHidden = false } = {}) {
  const unique = Array.from(new Set((ids || []).filter(Boolean)))
  if (!unique.length) return []
  const chunks = []
  for (let i = 0; i < unique.length; i += 30) chunks.push(unique.slice(i, i + 30))
  const snaps = await withTimeout(Promise.all(chunks.map(c => getDocs(query(postsCol(), where(documentId(), 'in', c))))))
  const byId = new Map()
  const found = snaps.flatMap(mapDocs)
  for (const p of (includeHidden ? found : visible(found))) byId.set(p.id, p)
  return unique.map(id => byId.get(id)).filter(Boolean)
}
