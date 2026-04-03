import type { ChatbridgeApprovedAppManifest, ChatbridgeApprovedCatalogSnapshot } from '@shared/chatbridge/contract'
import approvedCatalogSnapshots from '@shared/chatbridge/approvedCatalogSnapshots.json'
import { useEffect } from 'react'
import { createStore, useStore } from 'zustand'

export type ApprovedAppCatalogEntry = ChatbridgeApprovedAppManifest & {
  toolDiscoveryEnabled: boolean
}

type AppRuntimeCatalogEntry = ChatbridgeApprovedCatalogSnapshot & {
  toolDiscoveryEnabled?: boolean
}

type ApprovedCatalogState = {
  apps: ApprovedAppCatalogEntry[]
  loading: boolean
  loaded: boolean
  error: string | null
  refresh: () => Promise<void>
}

function isLocalRuntime() {
  if (typeof window === 'undefined') {
    return false
  }
  return window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
}

function toApprovedEntry(entry: AppRuntimeCatalogEntry, originBase: string): ApprovedAppCatalogEntry | null {
  const selectedEntryUrl = isLocalRuntime() ? entry.localUrl : entry.productionUrl
  if (!selectedEntryUrl) {
    return null
  }

  const entryUrl = new URL(selectedEntryUrl, originBase).toString()
  const origin = new URL(entryUrl).origin

  return {
    ...entry,
    entryUrl,
    origin,
    allowedOrigins: [origin],
    toolDiscoveryEnabled: entry.toolDiscoveryEnabled ?? false,
  }
}

function getSeedCatalog() {
  if (typeof window === 'undefined') {
    return []
  }

  return (approvedCatalogSnapshots as AppRuntimeCatalogEntry[])
    .map((entry) => toApprovedEntry(entry, window.location.origin))
    .filter((entry): entry is ApprovedAppCatalogEntry => Boolean(entry))
}

let refreshPromise: Promise<void> | null = null

export const approvedCatalogStore = createStore<ApprovedCatalogState>()((set) => ({
  apps: getSeedCatalog(),
  loading: false,
  loaded: false,
  error: null,
  refresh: async () => {
    if (typeof window === 'undefined') {
      return
    }

    if (refreshPromise) {
      return refreshPromise
    }

    refreshPromise = (async () => {
      set((state) => ({
        ...state,
        loading: true,
        error: null,
      }))

      try {
        const response = await fetch('/api/chatbridge/catalog', {
          credentials: 'include',
          cache: 'no-store',
        })

        if (!response.ok) {
          throw new Error('Failed to load the approved app catalog.')
        }

        const payload = (await response.json()) as { apps?: ChatbridgeApprovedAppManifest[] }
        const runtimeApps = Array.isArray(payload.apps) ? payload.apps : []
        set((state) => ({
          ...state,
          apps: runtimeApps.map((entry) => ({
            ...entry,
            toolDiscoveryEnabled: (entry as { toolDiscoveryEnabled?: boolean }).toolDiscoveryEnabled ?? false,
          })),
          loading: false,
          loaded: true,
          error: null,
        }))
      } catch (error) {
        set((state) => ({
          ...state,
          loading: false,
          loaded: true,
          error: error instanceof Error ? error.message : 'Failed to load the approved app catalog.',
        }))
      } finally {
        refreshPromise = null
      }
    })()

    return refreshPromise
  },
}))

export function initializeApprovedCatalog() {
  return approvedCatalogStore.getState().refresh()
}

export function refreshApprovedCatalog() {
  return approvedCatalogStore.getState().refresh()
}

export function useApprovedAppCatalog() {
  const apps = useStore(approvedCatalogStore, (state) => state.apps)
  const loaded = useStore(approvedCatalogStore, (state) => state.loaded)
  const loading = useStore(approvedCatalogStore, (state) => state.loading)
  const refresh = useStore(approvedCatalogStore, (state) => state.refresh)

  useEffect(() => {
    if (!loaded && !loading) {
      void refresh()
    }
  }, [loaded, loading, refresh])

  return apps
}

export function useApprovedCatalogMeta() {
  const loading = useStore(approvedCatalogStore, (state) => state.loading)
  const loaded = useStore(approvedCatalogStore, (state) => state.loaded)
  const error = useStore(approvedCatalogStore, (state) => state.error)
  return { loading, loaded, error }
}

export function getApprovedAppCatalog() {
  const apps = approvedCatalogStore.getState().apps
  return apps.length ? apps : getSeedCatalog()
}

export function getApprovedAppManifest(appId: string) {
  return getApprovedAppCatalog().find((app) => app.id === appId)
}

export function getToolDiscoveryApps() {
  return getApprovedAppCatalog().filter((app) => app.toolDiscoveryEnabled)
}
