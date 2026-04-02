import { createStore, useStore } from 'zustand'
import { browserLocalPersistence, getAuth, GoogleAuthProvider, onAuthStateChanged, setPersistence, signInWithPopup, signOut } from 'firebase/auth'
import { getApp, getApps, initializeApp } from 'firebase/app'
import {
  FIREBASE_API_KEY,
  FIREBASE_APP_ID,
  FIREBASE_AUTH_DOMAIN,
  FIREBASE_MESSAGING_SENDER_ID,
  FIREBASE_PROJECT_ID,
  FIREBASE_STORAGE_BUCKET,
} from '@/variables'

type ShellAuthStatus = 'idle' | 'loading' | 'signed-out' | 'signing-in' | 'signed-in' | 'error'

type ShellUser = {
  uid: string
  displayName: string | null
  email: string | null
  photoURL: string | null
}

type ShellAuthState = {
  enabled: boolean
  initialized: boolean
  status: ShellAuthStatus
  user: ShellUser | null
  error: string | null
  initialize: () => Promise<void>
  signInWithGoogle: () => Promise<void>
  signOutFromShell: () => Promise<void>
}

type FirebaseConfig = {
  apiKey: string
  authDomain: string
  projectId: string
  storageBucket: string
  messagingSenderId: string
  appId: string
}

function getBuildTimeFirebaseConfig(): FirebaseConfig | null {
  if (
    !FIREBASE_API_KEY ||
    !FIREBASE_AUTH_DOMAIN ||
    !FIREBASE_PROJECT_ID ||
    !FIREBASE_STORAGE_BUCKET ||
    !FIREBASE_MESSAGING_SENDER_ID ||
    !FIREBASE_APP_ID
  ) {
    return null
  }

  return {
    apiKey: FIREBASE_API_KEY,
    authDomain: FIREBASE_AUTH_DOMAIN,
    projectId: FIREBASE_PROJECT_ID,
    storageBucket: FIREBASE_STORAGE_BUCKET,
    messagingSenderId: FIREBASE_MESSAGING_SENDER_ID,
    appId: FIREBASE_APP_ID,
  }
}

function mapUser(user: { uid: string; displayName: string | null; email: string | null; photoURL: string | null }): ShellUser {
  return {
    uid: user.uid,
    displayName: user.displayName,
    email: user.email,
    photoURL: user.photoURL,
  }
}

async function syncPlatformShellSession(idToken: string) {
  const response = await fetch('/api/auth/session', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ idToken }),
  })

  if (!response.ok) {
    const payload = (await response.json().catch(() => ({ error: 'Failed to sync ChatBridge sign-in.' }))) as { error?: string }
    throw new Error(payload.error || 'Failed to sync ChatBridge sign-in.')
  }
}

async function clearPlatformShellSession() {
  await fetch('/api/auth/session', {
    method: 'DELETE',
    credentials: 'include',
  }).catch(() => {})
}

let listenerAttached = false
let initializePromise: Promise<void> | null = null
let runtimeFirebaseConfig: FirebaseConfig | null = getBuildTimeFirebaseConfig()

async function loadRuntimeFirebaseConfig() {
  if (runtimeFirebaseConfig) {
    return runtimeFirebaseConfig
  }

  try {
    const response = await fetch('/api/public-config', {
      credentials: 'include',
    })

    if (!response.ok) {
      throw new Error('Failed to read platform auth config.')
    }

    const payload = (await response.json()) as { firebase?: FirebaseConfig | null }
    runtimeFirebaseConfig = payload.firebase || null
  } catch (error) {
    console.warn('[shell-auth] failed to load runtime Firebase config', error)
    runtimeFirebaseConfig = null
  }

  return runtimeFirebaseConfig
}

function getFirebaseAuth() {
  const config = runtimeFirebaseConfig
  if (!config) {
    return null
  }

  const app = getApps().length > 0 ? getApp() : initializeApp(config)
  const auth = getAuth(app)
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  return { auth, provider }
}

export const shellAuthStore = createStore<ShellAuthState>()((set, get) => ({
  enabled: Boolean(runtimeFirebaseConfig),
  initialized: false,
  status: 'idle',
  user: null,
  error: null,
  initialize: async () => {
    if (initializePromise) {
      return initializePromise
    }

    initializePromise = (async () => {
      await loadRuntimeFirebaseConfig()
      const context = getFirebaseAuth()
      if (!context) {
        set({
          enabled: false,
          initialized: true,
          status: 'signed-out',
          user: null,
          error: null,
        })
        return
      }

      set({
        enabled: true,
        status: get().initialized ? get().status : 'loading',
        error: null,
      })

      await setPersistence(context.auth, browserLocalPersistence)

      if (!listenerAttached) {
        listenerAttached = true
        onAuthStateChanged(
          context.auth,
          (user) => {
            void (async () => {
              let errorMessage: string | null = null

              if (user) {
                try {
                  const idToken = await user.getIdToken()
                  await syncPlatformShellSession(idToken)
                } catch (error) {
                  errorMessage = error instanceof Error ? error.message : 'Failed to sync ChatBridge sign-in.'
                }
              } else {
                await clearPlatformShellSession()
              }

              set({
                enabled: true,
                initialized: true,
                status: user ? 'signed-in' : 'signed-out',
                user: user ? mapUser(user) : null,
                error: errorMessage,
              })
            })()
          },
          (error) => {
            set({
              enabled: true,
              initialized: true,
              status: 'error',
              user: null,
              error: error.message || 'Failed to read Google sign-in state.',
            })
          }
        )
      }
    })().finally(() => {
      initializePromise = null
    })

    return initializePromise
  },
  signInWithGoogle: async () => {
    await get().initialize()
    const context = getFirebaseAuth()
    if (!context) {
      set({
        enabled: false,
        initialized: true,
        status: 'error',
        error: 'Firebase auth is not configured for ChatBridge.',
      })
      return
    }

    await get().initialize()
    set({ status: 'signing-in', error: null })

    try {
      await setPersistence(context.auth, browserLocalPersistence)
      const result = await signInWithPopup(context.auth, context.provider)
      const idToken = await result.user.getIdToken()
      await syncPlatformShellSession(idToken)
      set({
        enabled: true,
        initialized: true,
        status: 'signed-in',
        user: mapUser(result.user),
        error: null,
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Google sign-in failed.'
      set({
        enabled: true,
        initialized: true,
        status: 'error',
        error: message,
      })
    }
  },
  signOutFromShell: async () => {
    const context = getFirebaseAuth()
    if (!context) {
      set({
        enabled: false,
        initialized: true,
        status: 'signed-out',
        user: null,
        error: null,
      })
      return
    }

    await signOut(context.auth)
    await clearPlatformShellSession()
    set({
      enabled: true,
      initialized: true,
      status: 'signed-out',
      user: null,
      error: null,
    })
  },
}))

export function initializeShellAuth() {
  return shellAuthStore.getState().initialize()
}

export function useShellAuthStore<T>(selector: (state: ShellAuthState) => T): T {
  return useStore(shellAuthStore, selector)
}
