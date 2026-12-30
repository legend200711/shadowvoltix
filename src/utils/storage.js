// Safe wrappers around localStorage.
// Safari private mode, some in-app browsers and locked-down WebViews throw on
// access — every call here fails soft so the app keeps working without storage.

function store() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

export const safeStorage = {
  get(key) {
    try { const s = store(); return s ? s.getItem(key) : null } catch { return null }
  },
  set(key, value) {
    try { const s = store(); if (!s) return false; s.setItem(key, value); return true } catch { return false }
  },
  remove(key) {
    try { const s = store(); if (s) s.removeItem(key) } catch { /* ignore */ }
  },
  getJSON(key, fallback = null) {
    const raw = this.get(key)
    if (raw == null) return fallback
    try { return JSON.parse(raw) } catch { return fallback }
  },
  setJSON(key, value) {
    try { return this.set(key, JSON.stringify(value)) } catch { return false }
  },
}

/** A yes/no flag for this tab only (sessionStorage: kept on reload, gone when the tab closes). */
export const sessionFlag = {
  get(key) {
    try { return typeof window !== 'undefined' && window.sessionStorage.getItem(key) === '1' } catch { return false }
  },
  set(key, on) {
    try {
      if (on) window.sessionStorage.setItem(key, '1')
      else window.sessionStorage.removeItem(key)
    } catch { /* ignore */ }
  },
}
