import { initializeApp } from 'firebase/app'
import {
  getAuth,
  initializeAuth,
  browserLocalPersistence,
  browserSessionPersistence,
  indexedDBLocalPersistence,
} from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'

// ShadowVoltix Firebase project — all values must come from .env
// Project ID: shadowvoltix (created exclusively for ShadowVoltix)
const firebaseConfig = {
  apiKey:            import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain:        import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL:       import.meta.env.VITE_FIREBASE_DATABASE_URL,
  projectId:         import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket:     import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId:             import.meta.env.VITE_FIREBASE_APP_ID,
}

// Runtime guard: log the active project in development so misconfiguration
// is immediately visible in the browser console.
if (import.meta.env.DEV) {
  console.info(
    '%c[ShadowVoltix] Firebase project: %s',
    'color:#00aaff;font-weight:bold',
    firebaseConfig.projectId || '(NOT SET — check .env)'
  )
  if (firebaseConfig.projectId !== 'shadowvoltix') {
    console.error(
      '[ShadowVoltix] ⚠️  WRONG FIREBASE PROJECT! Expected "shadowvoltix", got: "%s". ' +
      'Check your .env file and restart the dev server.',
      firebaseConfig.projectId
    )
  }
}

const app = initializeApp(firebaseConfig)

// Explicitly set persistence to the broadest-compatible ordered fallback:
//   1. indexedDBLocalPersistence — preferred (survives close+reopen)
//   2. browserLocalPersistence   — localStorage fallback
//   3. browserSessionPersistence — last resort (iOS private / WebView)
// This prevents silent auth failures on iOS Safari private browsing,
// Android WebViews, and in-app browsers that block indexedDB or localStorage.
let auth
try {
  auth = initializeAuth(app, {
    persistence: [
      indexedDBLocalPersistence,
      browserLocalPersistence,
      browserSessionPersistence,
    ],
  })
} catch (e) {
  // initializeAuth throws if called twice (e.g. HMR in dev).
  // Fall back to getAuth() which returns the already-initialised instance.
  auth = getAuth(app)
}

export { auth }
export const db = getFirestore(app)
export default app
