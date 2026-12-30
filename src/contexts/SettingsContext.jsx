import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { safeStorage } from '../utils/storage'

// Device-local preferences. Nothing here is stored in Firebase.
//   lowData     — Low-Data Mode: no artwork in lists, no preloading, fewer requests
//   liteMode    — Lite visuals: no blur/glow/decorative animation (older devices)
//   atmosphere  — the storm behind the app: auto | full | lite | static | off.
//                 Low-Data Mode and Lite visuals keep it still.
//   autoAdvance — play the next track in the queue automatically
// A setting the user never touched follows the device (Save-Data, 2G
// connections, low memory, "reduce motion").

export const SETTINGS_KEY = 'sv_settings_v1'
export const ATMOSPHERES = ['auto', 'full', 'lite', 'static', 'off']

// Choices saved by the previous version of the site, used until the
// visitor changes them here.
const LEGACY_KEYS = { lowData: 'sv_low_data', liteMode: 'sv_reduce_motion', atmosphere: 'sv_atmosphere' }

function loadStored() {
  const s = safeStorage.getJSON(SETTINGS_KEY, {}) || {}
  const out = typeof s === 'object' ? { ...s } : {}
  let migrated = false
  ;['lowData', 'liteMode'].forEach(key => {
    const v = safeStorage.get(LEGACY_KEYS[key])
    if (v === null) return
    if (typeof out[key] !== 'boolean' && (v === '1' || v === '0')) out[key] = v === '1'
    migrated = true
  })
  const atmo = safeStorage.get(LEGACY_KEYS.atmosphere)
  if (atmo !== null) {
    if (ATMOSPHERES.indexOf(out.atmosphere) === -1 && ATMOSPHERES.indexOf(atmo) !== -1) out.atmosphere = atmo
    migrated = true
  }
  if (ATMOSPHERES.indexOf(out.atmosphere) === -1) delete out.atmosphere
  if (migrated) {
    // Move the old choices over once, so "follow my device" sticks later.
    safeStorage.setJSON(SETTINGS_KEY, out)
    Object.keys(LEGACY_KEYS).forEach(k => safeStorage.remove(LEGACY_KEYS[k]))
  }
  return out
}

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
    memory: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : 0,
    cores: typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 0,
    reducedMotion,
  }
}

/** How much of the storm moves: by device for 'auto'; still with Low-Data or Lite. */
export function resolveAtmosphere(setting, { lowData, liteMode }, device = {}) {
  if (setting === 'off') return 'off'
  if (lowData || liteMode) return 'static'
  if (setting && setting !== 'auto' && ATMOSPHERES.indexOf(setting) !== -1) return setting
  const mem = device.memory || 0
  const cores = device.cores || 0
  if ((mem && mem <= 2) || (cores && cores <= 2)) return 'static'
  if ((mem && mem <= 4) || (cores && cores <= 4)) return 'lite'
  return 'full'
}

export function resolveSettings(stored, device = detectDevice()) {
  const s = stored && typeof stored === 'object' ? stored : {}
  const lowData = typeof s.lowData === 'boolean' ? s.lowData : (device.saveData || device.slowNetwork)
  const liteMode = typeof s.liteMode === 'boolean' ? s.liteMode : (device.lowMemory || device.fewCores || device.reducedMotion)
  const atmosphere = ATMOSPHERES.indexOf(s.atmosphere) !== -1 ? s.atmosphere : 'auto'
  return {
    lowData,
    liteMode,
    atmosphere,
    atmosphereLevel: resolveAtmosphere(atmosphere, { lowData, liteMode }, device),
    // The radio switches itself on when the site opens; with Low-Data Mode it
    // waits for POWER unless the listener chose otherwise.
    autoplay: typeof s.autoplay === 'boolean' ? s.autoplay : !lowData,
    autoAdvance: s.autoAdvance !== false,
  }
}

function applyRootClasses({ lowData, liteMode, atmosphereLevel }) {
  try {
    const root = document.documentElement
    root.classList.toggle('low-data', !!lowData)
    root.classList.toggle('perf-lite', !!(liteMode || lowData))
    ATMOSPHERES.forEach(v => root.classList.toggle(`atmo-${v}`, v === atmosphereLevel))
  } catch { /* ignore */ }
}

export function SettingsProvider({ children }) {
  const [stored, setStored] = useState(loadStored)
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
    isExplicit: key => (key === 'atmosphere' ? ATMOSPHERES.indexOf(stored.atmosphere) !== -1 : typeof stored[key] === 'boolean'),
    setSetting,
    resetSetting,
  }), [settings, device, stored, setSetting, resetSetting])

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}

const FALLBACK = { lowData: false, liteMode: false, atmosphere: 'auto', atmosphereLevel: 'static', autoplay: true, autoAdvance: true, device: {}, isExplicit: () => false, setSetting: () => {}, resetSetting: () => {} }

export function useSettings() {
  return useContext(SettingsContext) || FALLBACK
}
