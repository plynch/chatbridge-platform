# ChatBridge Local Setup

This repo is the platform shell. The apps live in separate sibling repos:

- `../chatbridge-plugin-chess`
- `../chatbridge-plugin-vocab-builder`
- `../chatbridge-plugin-math-defender`

## Platform env

Create `.env.local` in the platform repo with:

```bash
OPENROUTER_API_KEY=...
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
OPENROUTER_SITE_NAME=ChatBridge

FIREBASE_API_KEY=...
FIREBASE_AUTH_DOMAIN=...
FIREBASE_PROJECT_ID=...
FIREBASE_STORAGE_BUCKET=...
FIREBASE_MESSAGING_SENDER_ID=...
FIREBASE_APP_ID=...

GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_OAUTH_REDIRECT_URI=http://localhost:3000/api/google/callback
CHATBRIDGE_COOKIE_SECRET=...
```

## Run locally

Platform:

```bash
pnpm install
pnpm dev:web
```

Plugins:

```bash
cd ../chatbridge-plugin-chess && pnpm install && pnpm dev
cd ../chatbridge-plugin-vocab-builder && pnpm install && pnpm dev
cd ../chatbridge-plugin-math-defender && pnpm install && pnpm dev
```

Expected local URLs:

- Platform: `http://localhost:1212`
- Chess: `http://localhost:3201`
- Vocab Builder: `http://localhost:3202`
- Math Defender: `http://localhost:3203`

## What to test

1. Open the platform and start a fresh chat.
2. Ask to play Chess, study vocab, or practice math.
3. Verify the app opens in the workspace.
4. Verify the app can send state updates and completion back to chat.
5. Sign in with Google in the shell.
6. In Vocab Builder or Math Defender, create a Google Calendar reminder through the platform.

## Deployment notes

- The platform is deployed as a web app on Railway.
- App manifests are approved through the snapshot file at:
  - `src/shared/chatbridge/approvedCatalogSnapshots.json`
- Authenticated apps do not own provider OAuth. They request platform auth and platform capabilities through the bridge.
