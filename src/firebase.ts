import { initializeApp } from 'firebase/app'
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
  onAuthStateChanged,
  type User,
} from 'firebase/auth'

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

export const firebaseConfigured = Boolean(config.apiKey && config.authDomain && config.projectId && config.appId)

const app = firebaseConfigured ? initializeApp(config) : null
export const auth = app ? getAuth(app) : null

export function observeAuth(callback: (user: User | null) => void) {
  if (!auth) {
    callback(null)
    return () => undefined
  }
  return onAuthStateChanged(auth, callback)
}

export async function continueWithGoogle() {
  if (!auth) throw new Error('Firebase web configuration is missing.')
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  return signInWithPopup(auth, provider)
}

export async function registerWithEmail(email: string, password: string, displayName: string) {
  if (!auth) throw new Error('Firebase web configuration is missing.')
  const credential = await createUserWithEmailAndPassword(auth, email, password)
  if (displayName.trim()) await updateProfile(credential.user, { displayName: displayName.trim() })
  await sendEmailVerification(credential.user)
  return credential.user
}

export async function loginWithEmail(email: string, password: string) {
  if (!auth) throw new Error('Firebase web configuration is missing.')
  return (await signInWithEmailAndPassword(auth, email, password)).user
}

export async function resetPassword(email: string) {
  if (!auth) throw new Error('Firebase web configuration is missing.')
  await sendPasswordResetEmail(auth, email)
}

export async function logout() {
  if (!auth) return
  await signOut(auth)
}
