import type { ChatbridgeApprovedAppManifest } from '@shared/chatbridge/contract'

export const approvedAppCatalog: ChatbridgeApprovedAppManifest[] = [
  {
    id: 'chess',
    name: 'Chess',
    description: 'Play a game, analyze a position, and hand results back to chat.',
    version: '0.1.0',
    authType: 'internal',
    entryUrl: 'http://localhost:3201',
    origin: 'http://localhost:3201',
    allowedOrigins: ['http://localhost:3201'],
    suggestedDockHeight: 360,
    tools: [
      {
        name: 'chess.start_game',
        description: 'Start or resume a chess session.',
        parameters: {
          type: 'object',
          properties: {
            mode: { type: 'string', enum: ['play', 'analyze'] },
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
    entryUrl: 'http://localhost:3202',
    origin: 'http://localhost:3202',
    allowedOrigins: ['http://localhost:3202'],
    suggestedDockHeight: 340,
    tools: [
      {
        name: 'vocab_builder.start_session',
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
    entryUrl: 'http://localhost:3203',
    origin: 'http://localhost:3203',
    allowedOrigins: ['http://localhost:3203'],
    suggestedDockHeight: 340,
    tools: [
      {
        name: 'math_defender.start_run',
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

export function getApprovedAppManifest(appId: string) {
  return approvedAppCatalog.find((app) => app.id === appId)
}

