import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { safeStorage } from '../utils/storage'

// Device-local preferences. Nothing here is stored in Firebase.
//   lowData     — Low-Data Mode: no artwork in lists, no preloading, fewer requests
//   liteMode    — Lite visuals: no blur/glow/decorative animation (older devices)
//   autoAdvance — play the next track in the queue automatically
// A setting the user never touched follows the device (Save-Data, 2G
// connections, low memory, "reduce motion").

export const SETTINGS_KEY = 'sv_settings_v1'

const SettingsContext = createContext(null)

export function detectDevice() {
  const nav = typeof navigator !== 'undefined' ? navigator : {}
  const conn = nav.connection || nav.mozConnection || nav.webkitConnection
  let reducedMotion = false
  try { reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) } catch { /* ignore */ }
  return {
    saveData: !!(conn && conn.saveData),
    slowNetwork: !!(conn && /(^|-)2g$/.test(String(conn.effectiveType || ''))),
    lowMemory: typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 2,
    fewCores: typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency > 0 && nav.hardwareConcurrency <= 2,
    reducedMotion,
  }
}

export function resolveSettings(stored, device = detectDevice()) {
  const s = stored && typeof stored === 'object' ? stored : {}
  return {
    lowData: typeof s.lowData === 'boolean' ? s.lowData : (device.saveData || device.slowNetwork),
    liteMode: typeof s.liteMode === 'boolean' ? s.liteMode : (device.lowMemory || device.fewCores || device.reducedMotion),
    autoAdvance: s.autoAdvance !== false,
  }
}

function applyRootClasses({ lowData, liteMode }) {
  try {
    const root = document.documentElement
    root.classList.toggle('low-data', !!lowData)
    root.classList.toggle('perf-lite', !!(liteMode || lowData))
  } catch { /* ignore */ }
}

export function SettingsProvider({ children }) {
  const [stored, setStored] = useState(() => safeStorage.getJSON(SETTINGS_KEY, {}) || {})
  const [device, setDevice] = useState(detectDevice)
  const settings = useMemo(() => resolveSettings(stored, device), [stored, device])

  useEffect(() => { applyRootClasses(settings) }, [settings])

  // Follow Save-Data / connection changes while the user hasn't chosen explicitly.
  useEffect(() => {
    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection
    if (!conn || !conn.addEventListener) return
    const onChange = () => setDevice(detectDevice())
    conn.addEventListener('change', onChange)
    return () => conn.removeEventListener('change', onChange)
  }, [])

  const setSetting = useCallback((key, value) => {
    setStored(prev => {
      const next = { ...prev, [key]: value }
      safeStorage.setJSON(SETTINGS_KEY, next)
      return next
    })
  }, [])

  const resetSetting = useCallback(key => {
    setStored(prev => {
      const next = { ...prev }
      delete next[key]
      safeStorage.setJSON(SETTINGS_KEY, next)
      return next
    })
  }, [])

  const value = useMemo(() => ({
    ...settings,
    device,
    isExplicit: key => typeof stored[key] === 'boolean',
    setSetting,
    resetSetting,
  }), [settings, device, stored, setSetting, resetSetting])

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}

const FALLBACK = { lowData: false, liteMode: false, autoAdvance: true, device: {}, isExplicit: () => false, setSetting: () => {}, resetSetting: () => {} }

export function useSettings() {
  return useContext(SettingsContext) || FALLBACK
}
