// Device-local user preferences (no account needed, nothing sent to a server).
//   • lowData       — LOW-DATA MODE: no list artwork, no decorative animations,
//                      no web fonts, no preloading, smaller queries.
//   • reduceMotion  — disables decorative animations only.
// Defaults respect the browser's Save-Data and prefers-reduced-motion hints.
import { createContext, useContext, useEffect, useState, useCallback } from 'react'

const SettingsContext = createContext(null)

const KEY_LOW_DATA = 'sv_low_data'
const KEY_REDUCE_MOTION = 'sv_reduce_motion'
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

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('low-data', lowData)
    root.classList.toggle('reduce-motion', reduceMotion || lowData)
    // Web fonts are decorative — skip them entirely in Low-Data Mode.
    ensureFonts(!lowData)
  }, [lowData, reduceMotion])

  const setLowData = useCallback(v => { setLowDataState(v); writeBool(KEY_LOW_DATA, v) }, [])
  const setReduceMotion = useCallback(v => { setReduceMotionState(v); writeBool(KEY_REDUCE_MOTION, v) }, [])

  return (
    <SettingsContext.Provider value={{ lowData, setLowData, reduceMotion, setReduceMotion }}>
      {children}
    </SettingsContext.Provider>
  )
}

export function useSettings() {
  const ctx = useContext(SettingsContext)
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider')
  return ctx
}
