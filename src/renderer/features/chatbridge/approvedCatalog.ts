import type { ChatbridgeApprovedAppManifest, ChatbridgeApprovedCatalogSnapshot } from '@shared/chatbridge/contract'
import approvedCatalogSnapshots from '@shared/chatbridge/approvedCatalogSnapshots.json'

export type ApprovedAppCatalogEntry = ChatbridgeApprovedAppManifest & {
  toolDiscoveryEnabled: boolean
}

type AppRuntimeCatalogEntry = ChatbridgeApprovedCatalogSnapshot & {
  toolDiscoveryEnabled?: boolean
}

function isLocalRuntime() {
  if (typeof window === 'undefined') {
    return false
  }
  return window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
}

function toApprovedEntry(entry: AppRuntimeCatalogEntry): ApprovedAppCatalogEntry | null {
  const selectedEntryUrl = isLocalRuntime() ? entry.localUrl : entry.productionUrl
  if (!selectedEntryUrl || typeof window === 'undefined') {
    return null
  }

  const entryUrl = new URL(selectedEntryUrl, window.location.origin).toString()
  const origin = new URL(entryUrl).origin

  return {
    ...entry,
    entryUrl,
    origin,
    allowedOrigins: [origin],
    toolDiscoveryEnabled: entry.toolDiscoveryEnabled ?? false,
  }
}

const runtimeCatalog = approvedCatalogSnapshots as AppRuntimeCatalogEntry[]

export const approvedAppCatalog: ApprovedAppCatalogEntry[] = runtimeCatalog
  .map(toApprovedEntry)
  .filter((entry): entry is ApprovedAppCatalogEntry => Boolean(entry))

export function getApprovedAppManifest(appId: string) {
  return approvedAppCatalog.find((app) => app.id === appId)
}

export function getToolDiscoveryApps() {
  return approvedAppCatalog.filter((app) => app.toolDiscoveryEnabled)
}
