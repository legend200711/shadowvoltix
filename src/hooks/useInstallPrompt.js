/**
 * useInstallPrompt
 *
 * Captures the browser's beforeinstallprompt event so we can trigger
 * the native PWA install dialog at a time we choose, rather than the
 * default browser heuristic timing.
 *
 * Also detects:
 *  - isStandalone  → app is already installed / running as PWA
 *  - isIOS         → Safari on iPhone/iPad (no beforeinstallprompt)
 *  - canInstall    → native prompt is available (Android / desktop Chrome/Edge)
 */

import { useState, useEffect } from 'react'

export function useInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState(null)
  const [isStandalone, setIsStandalone]     = useState(false)
  const [isIOS, setIsIOS]                   = useState(false)

  useEffect(() => {
    // Detect standalone / installed PWA mode
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true ||
      document.referrer.startsWith('android-app://')
    setIsStandalone(standalone)

    // Detect iOS (iPhone / iPad) — Safari doesn't fire beforeinstallprompt
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    setIsIOS(ios)

    // Capture the deferred install prompt (Chrome / Edge / Android)
    const handler = (e) => {
      e.preventDefault()
      setDeferredPrompt(e)
    }
    window.addEventListener('beforeinstallprompt', handler)

    // If app gets installed, clear the prompt and mark as standalone
    const installedHandler = () => {
      setDeferredPrompt(null)
      setIsStandalone(true)
    }
    window.addEventListener('appinstalled', installedHandler)

    return () => {
      window.removeEventListener('beforeinstallprompt', handler)
      window.removeEventListener('appinstalled', installedHandler)
    }
  }, [])

  // Trigger the native install dialog
  async function promptInstall() {
    if (!deferredPrompt) return false
    deferredPrompt.prompt()
    const { outcome } = await deferredPrompt.userChoice
    if (outcome === 'accepted') {
      setDeferredPrompt(null)
      setIsStandalone(true)
    }
    return outcome === 'accepted'
  }

  return {
    canInstall:   !!deferredPrompt,
    isStandalone,
    isIOS,
    promptInstall,
  }
}
