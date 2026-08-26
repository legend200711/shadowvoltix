import { createContext, useContext, useState, useEffect } from 'react'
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

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [profileError, setProfileError] = useState(null)   // 'permission' | 'network' | null
  const [isOwner, setIsOwner] = useState(false)
  const [loading, setLoading] = useState(true)             // true until auth state known

  useEffect(() => {
    // Safety net: if onAuthStateChanged never fires (SDK init failure,
    // network problem before auth resolves) stop loading after 15s.
    const authTimeout = setTimeout(() => {
      console.warn('[AuthContext] Auth state timeout — forcing loading=false')
      setLoading(false)
    }, 15000)

    // Handle the result of a signInWithRedirect() call — fires on page load
    // after the Google auth redirect returns.  Must be called before
    // onAuthStateChanged so any redirect error surfaces correctly.
    getRedirectResult(auth).catch(err => {
      // Only log — onAuthStateChanged handles the success case automatically.
      // Errors here (e.g., unauthorized domain, closed by user) get surfaced
      // via the signInGoogle rejection that the UI catches.
      if (err?.code && err.code !== 'auth/redirect-cancelled-by-user') {
        console.warn('[AuthContext] getRedirectResult error:', err.code, err.message)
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

    if (isMobileBrowser()) {
      // Mobile browsers block popups — use redirect flow instead.
      // The page will reload; onAuthStateChanged picks up the user on return.
      await signInWithRedirect(auth, provider)
      // signInWithRedirect navigates away, so the lines below never run.
      return null
    }

    // Desktop: popup flow — profile loaded immediately before .then() resolves
    const cred = await signInWithPopup(auth, provider)
    await loadOrCreateProfile(cred.user)
    return cred.user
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
      signUpEmail, signInEmail, signInGoogle,
      signOut, resetPassword, deleteAccount, refreshProfile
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
