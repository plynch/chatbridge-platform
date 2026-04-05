import { createStore, useStore } from 'zustand'

type ShellAuthStatus = 'idle' | 'loading' | 'signed-out' | 'signing-in' | 'signed-in' | 'error'

type ShellUser = {
  uid: string
  displayName: string | null
  email: string | null
  photoURL: string | null
}

type ShellSessionStatusResponse = {
  configured?: boolean
  signedIn?: boolean
  provider?: string | null
  user?: ShellUser | null
}

type ShellAuthState = {
  enabled: boolean
  initialized: boolean
  status: ShellAuthStatus
  user: ShellUser | null
  provider: string | null
  error: string | null
  initialize: () => Promise<void>
  signInWithGoogle: () => Promise<void>
  signOutFromShell: (options?: { redirectTo?: string | null }) => Promise<void>
}

let initializePromise: Promise<void> | null = null

async function readShellSessionStatus() {
  const response = await fetch('/api/auth/session/status', {
    credentials: 'include',
  })

  if (!response.ok) {
    const payload = (await response.json().catch(() => ({ error: 'Failed to read ChatBridge account status.' }))) as {
      error?: string
    }
    throw new Error(payload.error || 'Failed to read ChatBridge account status.')
  }

  return (await response.json()) as ShellSessionStatusResponse
}

async function clearPlatformShellSession() {
  await fetch('/api/auth/session', {
    method: 'DELETE',
    credentials: 'include',
  }).catch(() => {})
}

export const shellAuthStore = createStore<ShellAuthState>()((set, get) => ({
  enabled: true,
  initialized: false,
  status: 'idle',
  user: null,
  provider: null,
  error: null,
  initialize: async () => {
    if (initializePromise) {
      return initializePromise
    }

    initializePromise = (async () => {
      set((state) => ({
        ...state,
        status: state.initialized ? state.status : 'loading',
        error: null,
      }))

      try {
        const payload = await readShellSessionStatus()
        set({
          enabled: payload.configured !== false,
          initialized: true,
          status: payload.signedIn ? 'signed-in' : 'signed-out',
          user: payload.signedIn ? payload.user || null : null,
          provider: payload.signedIn ? payload.provider || null : null,
          error: payload.configured === false ? 'Google sign-in is not configured on this deployment.' : null,
        })
      } catch (error) {
        set({
          enabled: false,
          initialized: true,
          status: 'error',
          user: null,
          provider: null,
          error: error instanceof Error ? error.message : 'Failed to read ChatBridge sign-in state.',
        })
      }
    })().finally(() => {
      initializePromise = null
    })

    return initializePromise
  },
  signInWithGoogle: async () => {
    await get().initialize()

    if (!get().enabled) {
      set({
        status: 'error',
        error: 'Google sign-in is not configured on this deployment.',
      })
      return
    }

    set({ status: 'signing-in', error: null })
    const authUrl = new URL('/api/auth/session/start', window.location.origin)
    authUrl.searchParams.set('returnTo', `${window.location.pathname}${window.location.search}`)
    window.location.assign(authUrl.toString())
  },
  signOutFromShell: async (options) => {
    await clearPlatformShellSession()
    set({
      enabled: true,
      initialized: true,
      status: 'signed-out',
      user: null,
      provider: null,
      error: null,
    })

    const redirectTo = options?.redirectTo ?? '/'
    if (typeof window !== 'undefined' && redirectTo) {
      const currentPath = `${window.location.pathname}${window.location.search}`
      if (currentPath !== redirectTo) {
        window.location.assign(redirectTo)
      }
    }
  },
}))

export function initializeShellAuth() {
  return shellAuthStore.getState().initialize()
}

export function useShellAuthStore<T>(selector: (state: ShellAuthState) => T): T {
  return useStore(shellAuthStore, selector)
}
