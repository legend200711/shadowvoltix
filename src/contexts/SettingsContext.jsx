// Device-local user preferences (no account needed, nothing sent to a server).
//   • lowData       — LOW-DATA MODE: no list artwork, no decorative animations,
//                      no web fonts, no preloading, smaller queries.
//   • reduceMotion  — disables decorative animations only.
//   • atmosphere    — storm background: 'auto' | 'full' | 'lite' | 'static' | 'off'.
//                      'auto' picks by device power; Low-Data / Reduce-motion
//                      force a still (static) background.
// Defaults respect the browser's Save-Data and prefers-reduced-motion hints.
import { createContext, useContext, useEffect, useState, useCallback } from 'react'

const SettingsContext = createContext(null)

const KEY_LOW_DATA = 'sv_low_data'
const KEY_REDUCE_MOTION = 'sv_reduce_motion'
const KEY_ATMOSPHERE = 'sv_atmosphere'
const ATMO_VALUES = ['auto', 'full', 'lite', 'static', 'off']
const FONT_HREF = 'https://fonts.googleapis.com/css2?family=Orbitron:wght@700;900&family=Rajdhani:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap'

function readBool(key, fallback) {
  try {
    const v = localStorage.getItem(key)
    if (v === '1') return true
    if (v === '0') return false
  } catch { /* storage blocked (private mode / old WebViews) */ }
  return fallback
}

function writeBool(key, value) {
  try { localStorage.setItem(key, value ? '1' : '0') } catch { /* ignore */ }
}

function defaultLowData() {
  try { return !!navigator.connection?.saveData } catch { return false }
}

function defaultReduceMotion() {
  try { return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches } catch { return false }
}

function readAtmosphere() {
  try {
    const v = localStorage.getItem(KEY_ATMOSPHERE)
    if (ATMO_VALUES.includes(v)) return v
  } catch { /* ignore */ }
  return 'auto'
}

// Rough device-power guess for 'auto': few cores / little memory → lighter effects.
function autoAtmosphere() {
  try {
    const mem = navigator.deviceMemory || 0
    const cores = navigator.hardwareConcurrency || 0
    if ((mem && mem <= 2) || (cores && cores <= 2)) return 'static'
    if ((mem && mem <= 4) || (cores && cores <= 4)) return 'lite'
  } catch { /* ignore */ }
  return 'full'
}

/** The atmosphere level actually shown, after device and setting rules. */
export function resolveAtmosphere(setting, { lowData, reduceMotion }) {
  if (setting === 'off') return 'off'
  if (lowData || reduceMotion) return 'static'
  if (setting === 'auto') return autoAtmosphere()
  return setting
}

function ensureFonts(enabled) {
  const existing = document.getElementById('sv-webfonts')
  if (!enabled) return
  if (existing) return
  const link = document.createElement('link')
  link.id = 'sv-webfonts'
  link.rel = 'stylesheet'
  link.href = FONT_HREF
  document.head.appendChild(link)
}

export function SettingsProvider({ children }) {
  const [lowData, setLowDataState] = useState(() => readBool(KEY_LOW_DATA, defaultLowData()))
  const [reduceMotion, setReduceMotionState] = useState(() => readBool(KEY_REDUCE_MOTION, defaultReduceMotion()))
  const [atmosphere, setAtmosphereState] = useState(readAtmosphere)
  const atmosphereLevel = resolveAtmosphere(atmosphere, { lowData, reduceMotion })

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('low-data', lowData)
    root.classList.toggle('reduce-motion', reduceMotion || lowData)
    // Web fonts are decorative — skip them entirely in Low-Data Mode.
    ensureFonts(!lowData)
  }, [lowData, reduceMotion])

  useEffect(() => {
    const root = document.documentElement
    ATMO_VALUES.forEach(v => root.classList.remove(`atmo-${v}`))
    root.classList.add(`atmo-${atmosphereLevel}`)
  }, [atmosphereLevel])

  const setLowData = useCallback(v => { setLowDataState(v); writeBool(KEY_LOW_DATA, v) }, [])
  const setReduceMotion = useCallback(v => { setReduceMotionState(v); writeBool(KEY_REDUCE_MOTION, v) }, [])
  const setAtmosphere = useCallback(v => {
    if (!ATMO_VALUES.includes(v)) return
    setAtmosphereState(v)
    try { localStorage.setItem(KEY_ATMOSPHERE, v) } catch { /* ignore */ }
  }, [])

  return (
    <SettingsContext.Provider value={{ lowData, setLowData, reduceMotion, setReduceMotion, atmosphere, setAtmosphere, atmosphereLevel }}>
      {children}
    </SettingsContext.Provider>
  )
}

export function useSettings() {
  const ctx = useContext(SettingsContext)
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider')
  return ctx
}
