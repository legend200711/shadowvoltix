import { initializeApp } from 'firebase/app'
import {
  getAuth,
  initializeAuth,
  browserLocalPersistence,
  browserSessionPersistence,
  indexedDBLocalPersistence,
} from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'

// ── ShadowVoltix canonical Firebase configuration ─────────────────────────────
// ALL values come from environment variables — NO hardcoded fallbacks.
// Dev: set in .env (see .env.example)
// CI/CD: set as GitHub Actions secrets (VITE_FIREBASE_*)
const EXPECTED_PROJECT_ID = 'shadowvoltix'

const firebaseConfig = {
  apiKey:            import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain:        import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  databaseURL:       import.meta.env.VITE_FIREBASE_DATABASE_URL,
  projectId:         import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket:     import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId:             import.meta.env.VITE_FIREBASE_APP_ID,
}

// ── Hard project validation — runs in ALL environments ───────────────────────
// If the env vars are missing (e.g. CI build without secrets) or point to the
// wrong project, halt immediately rather than silently using a wrong database.
if (!firebaseConfig.apiKey || !firebaseConfig.projectId) {
  const msg =
    'Firebase configuration is missing. ' +
    'Set all VITE_FIREBASE_* environment variables. ' +
    'In development: check your .env file. ' +
    'In CI: add VITE_FIREBASE_* repository secrets.'
  console.error('[ShadowVoltix] FATAL:', msg)
  throw new Error(msg)
}

if (firebaseConfig.projectId !== EXPECTED_PROJECT_ID) {
  const msg =
    `Incorrect Firebase project. Expected "${EXPECTED_PROJECT_ID}", ` +
    `got "${firebaseConfig.projectId}". ` +
    'Update VITE_FIREBASE_PROJECT_ID and all related env vars.'
  console.error('[ShadowVoltix] FATAL:', msg)
  throw new Error(msg)
}

// Safe to log project ID (not a secret) — confirms correct project on every load
console.info(
  '%c[ShadowVoltix] ACTIVE FIREBASE PROJECT: %s',
  'color:#00aaff;font-weight:bold',
  firebaseConfig.projectId
)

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
