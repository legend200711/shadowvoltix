// Shareable links and a share/copy helper that works on old browsers too.

/**
 * Absolute URL for an in-app route, e.g. appUrl('/play/abc') →
 * https://legend200711.github.io/shadowvoltix/#/play/abc
 * Built from the page's real location so it is correct on GitHub Pages
 * (sub-path), Cloudflare Pages, Firebase Hosting and localhost alike.
 */
export function appUrl(path = '/') {
  const loc = window.location
  const origin = loc.origin || `${loc.protocol}//${loc.host}`
  let base = loc.pathname || '/'
  // Drop a trailing file name such as index.html so links stay tidy.
  base = base.replace(/[^/]*\.html?$/i, '')
  if (!base.endsWith('/')) base += '/'
  const route = path.startsWith('/') ? path : `/${path}`
  return `${origin}${base}#${route}`
}

export const shareUrls = {
  track: id => appUrl(`/play/${encodeURIComponent(id)}`),
  album: id => appUrl(`/album/${encodeURIComponent(id)}`),
  artist: uid => appUrl(`/artist/${encodeURIComponent(uid)}`),
  playlist: (uid, id) => appUrl(`/playlist/${encodeURIComponent(uid)}/${encodeURIComponent(id)}`),
}

function legacyCopy(text) {
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.top = '-1000px'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.focus()
    ta.select()
    try { ta.setSelectionRange(0, text.length) } catch { /* old iOS */ }
    const ok = document.execCommand && document.execCommand('copy')
    document.body.removeChild(ta)
    return !!ok
  } catch {
    return false
  }
}

/** Copy text to the clipboard. Resolves true when it (probably) worked. */
export async function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext !== false) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch { /* fall back below */ }
  return legacyCopy(text)
}

/**
 * Share a link with the native share sheet when available, otherwise copy it.
 * Resolves 'shared' | 'copied' | 'prompted' | 'cancelled'.
 */
export async function shareLink({ title, text, url }) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url })
      return 'shared'
    } catch (err) {
      if (err && err.name === 'AbortError') return 'cancelled'
      // NotAllowedError etc. — fall back to copying
    }
  }
  if (await copyText(url)) return 'copied'
  try { window.prompt('Copy this link:', url) } catch { /* ignore */ }
  return 'prompted'
}

/** Convenience wrapper that reports the outcome through the toast system. */
export async function shareWithToast(toast, payload) {
  const result = await shareLink(payload)
  if (result === 'copied') toast.success('Link copied!')
  return result
}
