import { createContext, useContext, useState, useEffect, useRef } from 'react'
import {
  onAuthStateChanged, signOut as fbSignOut,
  createUserWithEmailAndPassword, signInWithEmailAndPassword,
  sendPasswordResetEmail, sendEmailVerification, deleteUser,
  GoogleAuthProvider, signInWithPopup, signInWithRedirect,
  getRedirectResult, updateProfile
} from 'firebase/auth'
import { doc, setDoc, getDoc, serverTimestamp } from 'firebase/firestore'
import { auth, db } from '../firebase/config'

const AuthContext = createContext(null)

// Detect mobile/in-app browsers that block popups — use redirect on those.
// Covers Android Chrome, Android WebView, iOS Safari, Instagram/Facebook in-app.
function isMobileBrowser() {
  const ua = navigator.userAgent || ''
  return /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(ua) ||
    // iOS Safari doesn't support popups in PWA standalone mode
    (window.navigator.standalone === true)
}

// Distinguish a real Firestore permission error from "document doesn't exist"
function isPermissionError(err) {
  return err?.code === 'permission-denied' || err?.code === 'PERMISSION_DENIED'
}

// Human-readable messages for Firebase Auth error codes
const AUTH_ERROR_MESSAGES = {
  'auth/user-not-found':              'No account found with that email.',
  'auth/wrong-password':              'Incorrect password.',
  'auth/invalid-credential':          'Incorrect email or password.',
  'auth/email-already-in-use':        'Email already in use. Try signing in instead.',
  'auth/weak-password':               'Password is too weak (minimum 8 characters).',
  'auth/invalid-email':               'Invalid email address.',
  'auth/too-many-requests':           'Too many attempts. Please try again later.',
  'auth/popup-closed-by-user':        'Sign-in cancelled.',
  'auth/popup-blocked':               'Pop-up blocked. Please allow pop-ups for this site.',
  'auth/cancelled-popup-request':     'Sign-in cancelled.',
  'auth/operation-not-allowed':       'This sign-in method is not enabled. Contact the site owner.',
  'auth/network-request-failed':      'Network error. Check your connection and try again.',
  'auth/internal-error':              'An internal error occurred. Please try again.',
  'auth/admin-restricted-operation':  'Sign-up is currently disabled.',
  'auth/unauthorized-domain':         'This domain is not authorized. Contact the site owner.',
  'auth/redirect-cancelled-by-user':  'Sign-in cancelled.',
  'auth/user-disabled':               'This account has been disabled.',
  'auth/account-exists-with-different-credential':
                                      'An account already exists with a different sign-in method.',
}

export function authErrorMessage(err) {
  if (!err) return 'Something went wrong.'
  return AUTH_ERROR_MESSAGES[err.code]
    || `${err.message || 'Something went wrong.'} (${err.code || 'unknown'})`
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [profileError, setProfileError] = useState(null)   // 'permission' | 'network' | null
  const [isOwner, setIsOwner] = useState(false)
  const [loading, setLoading] = useState(true)             // true until auth state known
  // Stores any error that came back from a signInWithRedirect() call so the
  // UI can display it after the page reloads (the modal will be remounted).
  const [redirectError, setRedirectError] = useState(null)
  // Pending redirect resolvers — lets signInGoogle() await getRedirectResult.
  const redirectResolveRef = useRef(null)
  const redirectRejectRef  = useRef(null)

  useEffect(() => {
    // Safety net: if onAuthStateChanged never fires (SDK init failure,
    // network problem before auth resolves) stop loading after 15s.
    const authTimeout = setTimeout(() => {
      console.warn('[AuthContext] Auth state timeout — forcing loading=false')
      setLoading(false)
    }, 15000)

    // Handle the result of a signInWithRedirect() call — fires on page load
    // after the Google auth redirect returns.  Must be called immediately on
    // mount so the result is captured before anything else runs.
    getRedirectResult(auth)
      .then(result => {
        // null = no pending redirect (normal page load), ignore.
        if (result) {
          console.log('[AuthContext] getRedirectResult success, uid:', result.user?.uid)
          // onAuthStateChanged will fire with the user — nothing to do here.
        }
        if (redirectResolveRef.current) {
          redirectResolveRef.current(result)
          redirectResolveRef.current = null
          redirectRejectRef.current  = null
        }
      })
      .catch(err => {
        // Surface redirect errors so the UI can display them after page reload.
        if (err?.code && err.code !== 'auth/redirect-cancelled-by-user') {
          console.warn('[AuthContext] getRedirectResult error:', err.code, err.message)
          setRedirectError(err)
        }
        if (redirectRejectRef.current) {
          redirectRejectRef.current(err)
          redirectResolveRef.current = null
          redirectRejectRef.current  = null
        }
      })

    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      clearTimeout(authTimeout)
      setProfileError(null)
      if (firebaseUser) {
        setUser(firebaseUser)
        // Check custom claims for owner role
        try {
          const idTokenResult = await firebaseUser.getIdTokenResult()
          setIsOwner(!!idTokenResult.claims.owner)
        } catch {
          setIsOwner(false)
        }
        // Load or create profile — always keyed on uid
        await loadOrCreateProfile(firebaseUser)
      } else {
        setUser(null)
        setProfile(null)
        setIsOwner(false)
      }
      setLoading(false)
    })
    return () => { unsub(); clearTimeout(authTimeout) }
  }, [])

  // ─────────────────────────────────────────────────────────────────
  // Core: read users/{uid}, create if missing, never throw silently
  // ─────────────────────────────────────────────────────────────────
  async function loadOrCreateProfile(firebaseUser) {
    const uid = firebaseUser.uid
    const ref = doc(db, 'users', uid)

    try {
      const snap = await getDoc(ref)

      if (snap.exists()) {
        // Profile found — load it and we're done
        setProfile(snap.data())
        setProfileError(null)
        return
      }

      // Profile missing — create it now
      // Use the most up-to-date displayName from the auth object.
      // For a brand-new email signup, updateProfile may not have resolved
      // yet by the time onAuthStateChanged fires, so we reload the user first.
      let displayName = firebaseUser.displayName
      if (!displayName) {
        try {
          await firebaseUser.reload()
          displayName = auth.currentUser?.displayName
        } catch { /* ignore reload error, fall back to Anonymous */ }
      }

      const newProfile = {
        uid,
        displayName: displayName || 'Anonymous',
        photoURL: firebaseUser.photoURL || null,
        bio: '',
        joinedAt: serverTimestamp(),
        audioCount: 0,
        likesReceived: 0,
        disabled: false
      }

      await setDoc(ref, newProfile)

      // Read back so we have server-resolved timestamps
      const created = await getDoc(ref)
      setProfile(created.exists() ? created.data() : newProfile)
      setProfileError(null)

    } catch (err) {
      console.error('[AuthContext] loadOrCreateProfile error:', err)
      if (isPermissionError(err)) {
        setProfileError('permission')
      } else {
        setProfileError('network')
      }
      // Don't set profile to null — keep any previously loaded profile
      // so a temporary network blip doesn't wipe the UI
    }
  }

  // ─────────────────────────────────────────────────────────────────
  // Sign up — let onAuthStateChanged handle profile creation.
  // We only call loadOrCreateProfile here as a safety net AFTER
  // updateProfile has committed so displayName is available.
  // ─────────────────────────────────────────────────────────────────
  async function signUpEmail(email, password, displayName) {
    const cred = await createUserWithEmailAndPassword(auth, email, password)

    // Set displayName before profile creation so it's captured correctly
    await updateProfile(cred.user, { displayName })

    // Fire verification email — don't block profile creation if it fails
    sendEmailVerification(cred.user).catch(() => {})

    // Create profile immediately with correct displayName.
    // onAuthStateChanged will also fire but loadOrCreateProfile is
    // idempotent — if doc already exists it just reads it.
    await loadOrCreateProfile(cred.user)

    return cred.user
  }

  async function signInEmail(email, password) {
    // Just authenticate — onAuthStateChanged will load/create the profile
    return signInWithEmailAndPassword(auth, email, password)
  }

  async function signInGoogle() {
    const provider = new GoogleAuthProvider()
    provider.setCustomParameters({ prompt: 'select_account' })

    // Always use redirect on mobile/WebView/PWA standalone.
    // Also use redirect on desktop if the page is served from a custom domain
    // that isn't remix-studio-4bf8a.firebaseapp.com — cross-origin popups are
    // blocked by Chrome/Safari when the OAuth handler domain differs from the
    // page's domain and the page domain isn't in Firebase's authorized list.
    // Redirect works regardless of domain as long as authDomain is correct.
    if (isMobileBrowser() || _shouldUseRedirect()) {
      await signInWithRedirect(auth, provider)
      // signInWithRedirect navigates away — lines below never run.
      return null
    }

    // Desktop on localhost or firebaseapp.com: try popup, fall back to redirect
    // if the browser blocks it (e.g. Safari ITP, popup blocker).
    try {
      const cred = await signInWithPopup(auth, provider)
      await loadOrCreateProfile(cred.user)
      return cred.user
    } catch (err) {
      if (err?.code === 'auth/popup-blocked' || err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request') {
        // Popup blocked or closed — silently fall back to redirect
        await signInWithRedirect(auth, provider)
        return null
      }
      throw err
    }
  }

  // Use redirect when the page origin is a custom domain (not localhost and not
  // the Firebase-owned *.firebaseapp.com or *.web.app domains).  Custom domains
  // need to be in Firebase's authorized list; even when they are, cross-origin
  // popups can be unreliable.  Redirect is always safe.
  function _shouldUseRedirect() {
    try {
      const host = window.location.hostname
      return (
        host !== 'localhost' &&
        host !== '127.0.0.1' &&
        !host.endsWith('.firebaseapp.com') &&
        !host.endsWith('.web.app')
      )
    } catch {
      return false
    }
  }

  function clearRedirectError() {
    setRedirectError(null)
  }

  async function signOut() {
    await fbSignOut(auth)
  }

  async function resetPassword(email) {
    await sendPasswordResetEmail(auth, email)
  }

  async function deleteAccount() {
    if (user) await deleteUser(user)
  }

  async function refreshProfile() {
    if (user) await loadOrCreateProfile(user)
  }

  return (
    <AuthContext.Provider value={{
      user, profile, profileError, isOwner, loading,
      redirectError, clearRedirectError,
      signUpEmail, signInEmail, signInGoogle,
      signOut, resetPassword, deleteAccount, refreshProfile,
      authErrorMessage,
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
