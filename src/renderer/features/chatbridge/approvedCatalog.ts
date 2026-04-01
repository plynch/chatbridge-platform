import type { ChatbridgeApprovedAppManifest } from '@shared/chatbridge/contract'

export type ApprovedAppCatalogEntry = ChatbridgeApprovedAppManifest & {
  toolDiscoveryEnabled: boolean
}

type AppRuntimeCatalogEntry = Omit<ApprovedAppCatalogEntry, 'entryUrl' | 'origin' | 'allowedOrigins' | 'toolDiscoveryEnabled'> & {
  localUrl: string
  productionUrl?: string
  toolDiscoveryEnabled?: boolean
}

function isLocalRuntime() {
  if (typeof window === 'undefined') {
    return false
  }
  return window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
}

function toApprovedEntry(entry: AppRuntimeCatalogEntry): ApprovedAppCatalogEntry | null {
  const entryUrl = isLocalRuntime() ? entry.localUrl : entry.productionUrl
  if (!entryUrl) {
    return null
  }

  const origin = new URL(entryUrl).origin

  return {
    ...entry,
    entryUrl,
    origin,
    allowedOrigins: [origin],
    toolDiscoveryEnabled: entry.toolDiscoveryEnabled ?? false,
  }
}

const runtimeCatalog: AppRuntimeCatalogEntry[] = [
  {
    id: 'chess',
    name: 'Chess',
    description: 'Play a game, analyze a position, and hand results back to chat.',
    version: '0.1.0',
    authType: 'internal',
    localUrl: 'http://localhost:3201',
    productionUrl: 'https://chatbridge-plugin-chess-staging-production.up.railway.app',
    suggestedDockHeight: 720,
    toolDiscoveryEnabled: true,
    tools: [
      {
        name: 'chess_start_game',
        description: 'Open the Chess app so the student can play or resume a game in the dock.',
        parameters: {
          type: 'object',
          properties: {
            mode: { type: 'string', enum: ['play', 'analyze'] },
            color: { type: 'string', enum: ['white', 'black', 'random'] },
            resume: { type: 'boolean' },
          },
        },
      },
    ],
  },
  {
    id: 'vocab-builder',
    name: 'Vocab Builder',
    description: 'Practice science vocabulary and create study reminders.',
    version: '0.1.0',
    authType: 'external-authenticated',
    localUrl: 'http://localhost:3202',
    suggestedDockHeight: 420,
    toolDiscoveryEnabled: false,
    tools: [
      {
        name: 'vocab_builder_start_session',
        description: 'Open a vocab practice session for a chosen word list.',
        parameters: {
          type: 'object',
          properties: {
            topic: { type: 'string' },
          },
        },
      },
    ],
  },
  {
    id: 'math-defender',
    name: 'Math Defender',
    description: 'Launch a fast-paced math challenge and report the result back to chat.',
    version: '0.1.0',
    authType: 'internal',
    localUrl: 'http://localhost:3203',
    suggestedDockHeight: 420,
    toolDiscoveryEnabled: false,
    tools: [
      {
        name: 'math_defender_start_run',
        description: 'Start a new math defense run.',
        parameters: {
          type: 'object',
          properties: {
            skill: { type: 'string' },
            difficulty: { type: 'string' },
          },
        },
      },
    ],
  },
]

export const approvedAppCatalog: ApprovedAppCatalogEntry[] = runtimeCatalog
  .map(toApprovedEntry)
  .filter((entry): entry is ApprovedAppCatalogEntry => Boolean(entry))

export function getApprovedAppManifest(appId: string) {
  return approvedAppCatalog.find((app) => app.id === appId)
}

export function getToolDiscoveryApps() {
  return approvedAppCatalog.filter((app) => app.toolDiscoveryEnabled)
}
