import { createContext, useContext, useState, useEffect } from 'react'
import {
  onAuthStateChanged, signOut as fbSignOut,
  createUserWithEmailAndPassword, signInWithEmailAndPassword,
  sendPasswordResetEmail, sendEmailVerification, deleteUser,
  updateProfile
} from 'firebase/auth'
import { doc, setDoc, getDoc, serverTimestamp } from 'firebase/firestore'
import { auth, db } from '../firebase/config'

const AuthContext = createContext(null)

// The one email address that always gets owner/admin access
const OWNER_EMAIL = 'christijrina46@gmail.com'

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

  useEffect(() => {
    // Safety net: if onAuthStateChanged never fires (SDK init failure,
    // network problem before auth resolves) stop loading after 15s.
    const authTimeout = setTimeout(() => {
      console.warn('[AuthContext] Auth state timeout — forcing loading=false')
      setLoading(false)
    }, 15000)

    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      clearTimeout(authTimeout)
      setProfileError(null)
      if (firebaseUser) {
        setUser(firebaseUser)
        // Owner if custom claim is set OR if email matches the owner address
        try {
          const idTokenResult = await firebaseUser.getIdTokenResult()
          setIsOwner(!!idTokenResult.claims.owner || firebaseUser.email === OWNER_EMAIL)
        } catch {
          setIsOwner(firebaseUser.email === OWNER_EMAIL)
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
      signUpEmail, signInEmail,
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
