// Shared audio post deletion utility
// Used by track menus, PlayerPage, the artist page and AdminPage.
// Handles: R2 file cleanup (via the EXISTING upload Worker) + Firestore doc deletion.
// Subcollection docs (comments, likes) orphan harmlessly once the parent is gone.

import { doc, deleteDoc, updateDoc, increment, collection, query, where, getDocs, limit } from 'firebase/firestore'
import { db } from '../firebase/config'
import { UPLOAD_WORKER_URL } from '../config/constants'
import { invalidateCatalog } from '../services/catalog'

export async function deleteR2File(key) {
  if (!key) return
  let timer = null
  try {
    const opts = { method: 'DELETE' }
    // AbortController is missing on Safari 12.0 — still delete, just without a timeout.
    if (typeof AbortController !== 'undefined') {
      const controller = new AbortController()
      timer = setTimeout(() => controller.abort(), 10000)
      opts.signal = controller.signal
    }
    await fetch(`${UPLOAD_WORKER_URL}/${key}`, opts)
  } catch {
    // R2 cleanup failure is non-fatal — log but continue
    console.warn('[deleteAudioPost] R2 delete failed for key:', key)
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/**
 * After a track is removed: if it was the last track of its album, remove the
 * album's shared artwork file too. Best effort — never throws.
 */
async function cleanupAlbum(post) {
  if (!post || !post.albumId || !post.r2AlbumCoverKey) return
  try {
    const snap = await getDocs(query(collection(db, 'audioPosts'), where('albumId', '==', post.albumId), where('uid', '==', post.uid), limit(2)))
    const remaining = snap.docs.filter(d => d.id !== post.id)
    if (remaining.length === 0) await deleteR2File(post.r2AlbumCoverKey)
  } catch {
    /* ignore */
  }
}

/**
 * Deletes an audio post and its associated files.
 * @param {object} post - The Firestore post document data (must include .id)
 * @param {object} options
 * @param {function} options.onSuccess - called after successful deletion
 * @param {function} options.onError   - called with error message string on failure
 */
export async function deleteAudioPost(post, { onSuccess, onError } = {}) {
  try {
    // 1. Delete R2 audio + per-track cover files (shared album art is handled below)
    await deleteR2File(post.r2AudioKey)
    await deleteR2File(post.r2CoverKey)

    // 2. Delete the Firestore document
    await deleteDoc(doc(db, 'audioPosts', post.id))

    // 3. Best-effort housekeeping (allowed for the owner or an admin by the existing rules)
    if (post.uid) {
      updateDoc(doc(db, 'users', post.uid), { audioCount: increment(-1) }).catch(() => {})
    }
    await cleanupAlbum(post)
    invalidateCatalog()

    onSuccess?.()
  } catch (err) {
    console.error('[deleteAudioPost] error:', err)
    const msg = err?.code === 'permission-denied'
      ? 'You do not have permission to delete this post.'
      : 'Failed to delete. Please try again.'
    onError?.(msg)
  }
}
