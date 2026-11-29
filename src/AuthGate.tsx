import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import type { User } from 'firebase/auth'
import {
  continueWithGoogle,
  firebaseConfigured,
  loginWithEmail,
  logout,
  observeAuth,
  registerWithEmail,
  resetPassword,
} from './firebase'
import { sendEmailVerification as resendVerification } from 'firebase/auth'
import './App.css'

function authenticationErrorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error && 'message' in error) {
    const firebaseError = error as { code: string; message: string }
    switch (firebaseError.code) {
      case 'auth/email-already-in-use': return 'This email is already registered. Sign in or reset your password.'
      case 'auth/invalid-credential':
      case 'auth/wrong-password': return 'Incorrect email or password.'
      case 'auth/user-not-found': return 'No account was found for this email.'
      case 'auth/weak-password': return 'Use a stronger password with at least 6 characters.'
      case 'auth/invalid-email': return 'Enter a valid email address.'
      case 'auth/too-many-requests': return 'Too many attempts. Wait a few minutes and try again.'
      case 'auth/popup-closed-by-user': return 'Google sign-in was cancelled.'
      case 'auth/network-request-failed': return 'Network error. Check your connection and try again.'
      default: return firebaseError.message
    }
  }
  return error instanceof Error ? error.message : 'Authentication could not be completed.'
}

export function AuthGate({ children }: { children: (user: User) => ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [checking, setChecking] = useState(true)
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => observeAuth((next) => {
    setUser(next)
    setChecking(false)
  }), [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setMessage('')
    try {
      if (mode === 'register') {
        await registerWithEmail(email, password, name)
        setMessage('Verification email sent. Open the email and verify this account before signing in.')
        await logout()
      } else if (mode === 'reset') {
        await resetPassword(email)
        setMessage('Password reset instructions were sent to your email.')
      } else {
        const signedInUser = await loginWithEmail(email, password)
        if (!signedInUser.emailVerified) {
          setMessage('Your email is not verified yet. Open the verification email, then sign in again.')
          await logout()
        }
      }
    } catch (error) {
      setMessage(authenticationErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  async function google() {
    setBusy(true)
    setMessage('')
    try {
      await continueWithGoogle()
    } catch (error) {
      setMessage(authenticationErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  async function resendVerificationEmail() {
    if (!user) return
    setBusy(true)
    setMessage('')
    try {
      await resendVerification(user)
      setMessage('A fresh verification email was sent.')
    } catch (error) {
      setMessage(authenticationErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  async function checkVerification() {
    if (!user) return
    setBusy(true)
    setMessage('')
    try {
      await user.reload()
      if (user.emailVerified) {
        window.location.reload()
      } else {
        setMessage('Email is still unverified. Open the verification link from your inbox, including any spam folder.')
      }
    } catch (error) {
      setMessage(authenticationErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  if (checking) return <div className="auth-page"><div className="auth-card">Checking session…</div></div>

  if (!firebaseConfigured) {
    return <div className="auth-page">
      <div className="auth-card">
        <span className="section-kicker">CONFIGURATION REQUIRED</span>
        <h1>Firebase Authentication</h1>
        <p>Set the Vite Firebase web configuration variables, then restart the frontend.</p>
        {children(null as unknown as User)}
      </div>
    </div>
  }

  if (!user) {
    return <div className="auth-page">
      <form className="auth-card" onSubmit={submit}>
        <span className="section-kicker">FRAUD SHIELD ACCOUNT</span>
        <h1>{mode === 'register' ? 'Create your account' : mode === 'reset' ? 'Reset password' : 'Welcome back'}</h1>
        {mode !== 'reset' && <button type="button" className="button button-primary auth-google" onClick={google} disabled={busy}>Continue with Google</button>}
        {mode !== 'reset' && <div className="auth-divider"><span /> OR <span /></div>}
        {mode === 'register' && <input className="auth-input" value={name} onChange={(event) => setName(event.target.value)} placeholder="Full name" required autoComplete="name" />}
        <input className="auth-input" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Email address" required autoComplete="email" inputMode="email" />
        {mode !== 'reset' && <input className="auth-input" type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Password" minLength={6} required autoComplete={mode === 'register' ? 'new-password' : 'current-password'} />}
        {message && <div className="form-error" role="alert">{message}</div>}
        <button className="button button-primary" type="submit" disabled={busy}>{mode === 'register' ? 'Create account' : mode === 'reset' ? 'Send reset email' : 'Sign in'}</button>
        <div className="auth-links">
          {mode !== 'login' && <button type="button" onClick={() => setMode('login')}>Back to sign in</button>}
          {mode === 'login' && <button type="button" onClick={() => setMode('register')}>Create account</button>}
          {mode === 'login' && <button type="button" onClick={() => setMode('reset')}>Forgot password</button>}
        </div>
      </form>
    </div>
  }

  if (!user.emailVerified && user.providerData.every((provider) => provider.providerId !== 'google.com')) {
    return <div className="auth-page"><div className="auth-card">
      <span className="section-kicker">EMAIL VERIFICATION REQUIRED</span>
      <h1>Verify your email</h1>
      <p>Check your inbox, then open the verification link. After verification, check again or sign in again.</p>
      {message && <div className="form-error" role="alert">{message}</div>}
      <button className="button button-quiet" onClick={resendVerificationEmail} disabled={busy}>Resend verification email</button>
      <button className="button button-primary" onClick={checkVerification} disabled={busy}>I have verified my email</button>
      <button className="button button-quiet" onClick={async () => { await logout(); window.location.reload() }}>Sign out</button>
    </div></div>
  }

  return <>{children(user)}</>
}
