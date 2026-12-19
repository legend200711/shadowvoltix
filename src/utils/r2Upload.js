// Upload / delete helpers for the EXISTING Cloudflare Worker → R2 pipeline.
// The Worker itself (worker/index.js) is unchanged; these helpers only call
// its existing PUT and DELETE endpoints exactly as the original code did.

export const WORKER_URL = 'https://shadow-nexus-dj-upload.nthntjrn.workers.dev'

/**
 * Uploads a file with progress reporting and cancellation.
 * Returns { promise, abort }. promise resolves to the public URL.
 * Errors carry .canceled = true when aborted by the user.
 */
export function uploadToR2(file, key, { contentType, userId, onProgress } = {}) {
  const xhr = new XMLHttpRequest()
  const promise = new Promise((resolve, reject) => {
    xhr.open('PUT', `${WORKER_URL}/${key}`)
    xhr.setRequestHeader('Content-Type', contentType || file.type)
    if (userId) xhr.setRequestHeader('X-User-Id', userId)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(e.loaded, e.total)
    }
    xhr.onload = () => {
      let data = null
      try { data = JSON.parse(xhr.responseText) } catch { /* non-JSON */ }
      if (xhr.status >= 200 && xhr.status < 300) {
        if (data?.url) resolve(data.url)
        else reject(new Error('Invalid response from upload server.'))
      } else {
        reject(new Error(data?.error || `Upload failed (${xhr.status})`))
      }
    }
    xhr.onerror = () => reject(new Error('Network error during upload. Check your connection and retry.'))
    xhr.onabort = () => {
      const err = new Error('Upload canceled.')
      err.canceled = true
      reject(err)
    }
    xhr.send(file)
  })
  return { promise, abort: () => { try { xhr.abort() } catch { /* ignore */ } } }
}

/** Best-effort delete of an uploaded object (used to clean up canceled/failed publishes). */
export async function deleteFromR2(key) {
  if (!key) return
  try {
    const controller = new AbortController()
    const t = setTimeout(() => controller.abort(), 10000)
    await fetch(`${WORKER_URL}/${key}`, { method: 'DELETE', signal: controller.signal })
    clearTimeout(t)
  } catch {
    console.warn('[r2] cleanup failed for', key)
  }
}
