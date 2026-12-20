// Shared audio post deletion utility
// Used by AudioCard, PlayerPage, and AdminPage
// Handles: R2 file cleanup + Firestore doc deletion
// Subcollection docs (comments, likes) are cleaned up by Firestore TTL/rules
// or can be left — they orphan harmlessly since the parent is gone.

import { doc, deleteDoc, collection, getDocs } from 'firebase/firestore'
import { db } from '../firebase/config'
import { emitCatalogChange } from './catalogEvents'

const WORKER_URL = 'https://shadow-nexus-dj-upload.nthntjrn.workers.dev'

async function deleteR2File(key) {
  if (!key) return
  try {
    const controller = new AbortController()
    const t = setTimeout(() => controller.abort(), 10000)
    await fetch(`${WORKER_URL}/${key}`, { method: 'DELETE', signal: controller.signal })
    clearTimeout(t)
  } catch {
    // R2 cleanup failure is non-fatal — log but continue
    console.warn('[deleteAudioPost] R2 delete failed for key:', key)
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
    // 1. Delete R2 audio + cover files
    await deleteR2File(post.r2AudioKey)
    await deleteR2File(post.r2CoverKey)

    // 2. Delete the Firestore document
    await deleteDoc(doc(db, 'audioPosts', post.id))

    // Every open page (and the player queue) drops the song right away
    emitCatalogChange('deleted', [post.id])
    onSuccess?.()
  } catch (err) {
    console.error('[deleteAudioPost] error:', err)
    const msg = err?.code === 'permission-denied'
      ? 'You do not have permission to delete this post.'
      : 'Failed to delete. Please try again.'
    onError?.(msg)
  }
}
