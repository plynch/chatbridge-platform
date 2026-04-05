import type { ChatbridgeApprovedAppManifest } from '@shared/chatbridge/contract'

type ChatbridgeTraceEvent = {
  kind:
    | 'chatbridge.tools.discovered'
    | 'chatbridge.app.opened'
    | 'chatbridge.app.tool.requested'
    | 'chatbridge.app.tool.delivered'
    | 'chatbridge.app.ready'
    | 'chatbridge.app.complete'
  chatSessionId: string
  appId?: string
  appName?: string
  appSessionId?: string
  toolName?: string
  invocationId?: string
  source?: string
  summary?: string
  argKeys?: string[]
  metadata?: Record<string, string | number | boolean | string[]>
}

const TRACE_ENDPOINT = '/api/chatbridge/trace'
const tracedToolDiscoveryKeys = new Set<string>()

function sanitizeTraceString(value: unknown, maxLength = 160) {
  if (typeof value !== 'string') {
    return undefined
  }
  const trimmed = value.trim()
  if (!trimmed) {
    return undefined
  }
  return trimmed.slice(0, maxLength)
}

function sanitizeTraceStringArray(values: unknown, maxItems = 12, maxLength = 80) {
  if (!Array.isArray(values)) {
    return undefined
  }

  const sanitized = values
    .map((value) => sanitizeTraceString(value, maxLength))
    .filter((value): value is string => Boolean(value))
    .slice(0, maxItems)

  return sanitized.length ? sanitized : undefined
}

function summarizeArgKeys(args: Record<string, unknown>) {
  return Object.keys(args)
    .map((key) => sanitizeTraceString(key, 80))
    .filter((value): value is string => Boolean(value))
    .sort()
    .slice(0, 12)
}

function summarizeTraceMetadata(metadata: Record<string, unknown> | undefined) {
  if (!metadata) {
    return undefined
  }

  const sanitized = Object.fromEntries(
    Object.entries(metadata)
      .map(([key, value]) => {
        const safeKey = sanitizeTraceString(key, 80)
        if (!safeKey) {
          return null
        }

        if (typeof value === 'string') {
          const safeValue = sanitizeTraceString(value, 200)
          return safeValue ? [safeKey, safeValue] : null
        }

        if (typeof value === 'number' || typeof value === 'boolean') {
          return [safeKey, value]
        }

        if (Array.isArray(value)) {
          const safeValue = sanitizeTraceStringArray(value, 12, 80)
          return safeValue ? [safeKey, safeValue] : null
        }

        return null
      })
      .filter((entry): entry is [string, string | number | boolean | string[]] => Boolean(entry))
  )

  return Object.keys(sanitized).length ? sanitized : undefined
}

function emitChatbridgeTrace(event: ChatbridgeTraceEvent) {
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    return
  }

  void fetch(TRACE_ENDPOINT, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
    },
    keepalive: true,
    body: JSON.stringify(event),
  }).catch(() => {
    // Tracing should never block the product.
  })
}

export function traceChatbridgeToolDiscovery(sessionId: string, manifests: ChatbridgeApprovedAppManifest[]) {
  const manifestSummary = manifests.map((manifest) => ({
    appId: manifest.id,
    appName: manifest.name,
    toolNames: manifest.tools.map((tool) => tool.name).sort(),
  }))
  const discoveryKey = `${sessionId}:${JSON.stringify(manifestSummary)}`
  if (tracedToolDiscoveryKeys.has(discoveryKey)) {
    return
  }
  tracedToolDiscoveryKeys.add(discoveryKey)

  emitChatbridgeTrace({
    kind: 'chatbridge.tools.discovered',
    chatSessionId: sessionId,
    metadata: {
      appCount: manifestSummary.length,
      toolCount: manifestSummary.reduce((count, manifest) => count + manifest.toolNames.length, 0),
      apps: manifestSummary.map((manifest) => `${manifest.appId}:${manifest.toolNames.join(',')}`),
    },
  })
}

export function traceChatbridgeAppOpened(
  chatSessionId: string,
  manifest: ChatbridgeApprovedAppManifest,
  appSessionId: string,
  source: 'direct-open' | 'tool-open'
) {
  emitChatbridgeTrace({
    kind: 'chatbridge.app.opened',
    chatSessionId,
    appId: manifest.id,
    appName: manifest.name,
    appSessionId,
    source,
  })
}

export function traceChatbridgeToolRequested(
  chatSessionId: string,
  manifest: ChatbridgeApprovedAppManifest,
  appSessionId: string | undefined,
  toolName: string,
  args: Record<string, unknown>,
  source = 'model-tool'
) {
  emitChatbridgeTrace({
    kind: 'chatbridge.app.tool.requested',
    chatSessionId,
    appId: manifest.id,
    appName: manifest.name,
    appSessionId,
    toolName: sanitizeTraceString(toolName, 120),
    source,
    argKeys: summarizeArgKeys(args),
  })
}

export function traceChatbridgeToolDelivered(params: {
  chatSessionId: string
  manifest: ChatbridgeApprovedAppManifest
  appSessionId?: string
  toolName: string
  invocationId: string
}) {
  emitChatbridgeTrace({
    kind: 'chatbridge.app.tool.delivered',
    chatSessionId: params.chatSessionId,
    appId: params.manifest.id,
    appName: params.manifest.name,
    appSessionId: params.appSessionId,
    toolName: sanitizeTraceString(params.toolName, 120),
    invocationId: sanitizeTraceString(params.invocationId, 120),
  })
}

export function traceChatbridgeAppReady(params: {
  chatSessionId: string
  manifest: ChatbridgeApprovedAppManifest
  appSessionId?: string
  summary?: string
}) {
  emitChatbridgeTrace({
    kind: 'chatbridge.app.ready',
    chatSessionId: params.chatSessionId,
    appId: params.manifest.id,
    appName: params.manifest.name,
    appSessionId: params.appSessionId,
    summary: sanitizeTraceString(params.summary, 200),
  })
}

export function traceChatbridgeAppComplete(params: {
  chatSessionId: string
  manifest: ChatbridgeApprovedAppManifest
  appSessionId?: string
  summary?: string
  metadata?: Record<string, unknown>
}) {
  emitChatbridgeTrace({
    kind: 'chatbridge.app.complete',
    chatSessionId: params.chatSessionId,
    appId: params.manifest.id,
    appName: params.manifest.name,
    appSessionId: params.appSessionId,
    summary: sanitizeTraceString(params.summary, 200),
    metadata: summarizeTraceMetadata(params.metadata),
  })
}
