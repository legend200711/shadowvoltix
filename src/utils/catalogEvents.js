// Catalog change notifications — lets every open page refresh itself when a
// song is uploaded or deleted, without a manual reload.
//
// Purely client-side: a window event for this tab plus a BroadcastChannel for
// other open tabs/windows of the app. No Firebase or Cloudflare changes.
// Uploads/deletes made by OTHER people reach the Home feed through its live
// Firestore listener, and other pages through useCatalogRefresh's
// refresh-when-you-come-back behaviour.

import { useEffect, useRef } from 'react'
import { invalidateRecentCache } from './catalog'

const EVENT = 'sv:catalog-changed'
const CHANNEL = 'sv-catalog'

let channel = null
function getChannel() {
  if (channel || typeof BroadcastChannel === 'undefined') return channel
  try {
    channel = new BroadcastChannel(CHANNEL)
    channel.onmessage = e => {
      invalidateRecentCache()
      window.dispatchEvent(new CustomEvent(EVENT, { detail: { ...(e.data || {}), remote: true } }))
    }
  } catch { channel = null }
  return channel
}

/**
 * Announce a catalog change.
 * @param {'published'|'deleted'|'updated'} type
 * @param {string[]} ids  affected audioPost ids
 */
export function emitCatalogChange(type, ids = []) {
  invalidateRecentCache()
  const detail = { type, ids: ids.filter(Boolean) }
  window.dispatchEvent(new CustomEvent(EVENT, { detail }))
  try { getChannel()?.postMessage(detail) } catch { /* ignore */ }
}

/** Subscribe to catalog changes. Returns an unsubscribe function. */
export function onCatalogChange(handler) {
  getChannel()
  const fn = e => handler(e.detail || {})
  window.addEventListener(EVENT, fn)
  return () => window.removeEventListener(EVENT, fn)
}

const REFOCUS_MIN_MS = 60_000

/**
 * Calls `refresh(detail)` whenever songs are uploaded/deleted in this app
 * (any tab), and when the page becomes visible again after at least a minute
 * away (to pick up other people's changes). Uses the latest `refresh` without
 * re-subscribing.
 */
export function useCatalogRefresh(refresh, { onRefocus = true } = {}) {
  const ref = useRef(refresh)
  ref.current = refresh
  useEffect(() => {
    const off = onCatalogChange(d => ref.current?.(d))
    let hiddenAt = 0
    function onVis() {
      if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return }
      if (onRefocus && hiddenAt && Date.now() - hiddenAt >= REFOCUS_MIN_MS) {
        invalidateRecentCache()
        ref.current?.({ type: 'refocus', ids: [] })
      }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => { off(); document.removeEventListener('visibilitychange', onVis) }
  }, [onRefocus])
}
