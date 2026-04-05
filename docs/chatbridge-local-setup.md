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
CHATBRIDGE_ADMIN_TOKEN=...
# Optional local dev fallback if you do not want to provision libsql yet:
# CHATBRIDGE_ALLOW_LOCAL_REGISTRATION_STORAGE=1
# Preferred for hosted environments:
# CHATBRIDGE_REGISTRATION_DATABASE_URL=...
# CHATBRIDGE_REGISTRATION_DATABASE_AUTH_TOKEN=...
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
5. Open `Settings -> Account` and sign in to ChatBridge.
6. In `Settings -> Saved Logins`, verify Google Calendar access is ready or refresh Google access for reminder-capable apps.
7. In Vocab Builder or Math Defender, create a Google Calendar reminder through the platform.

## Deployment notes

- The platform is deployed as a web app on Railway.
- Third-party apps can submit themselves for review through:
  - `POST /api/chatbridge/registrations`
- Reviewer reads and decisions require:
  - `GET /api/chatbridge/registrations`
  - `GET /api/chatbridge/registrations/:id`
  - `POST /api/chatbridge/registrations/:id/review`
  - `POST /api/chatbridge/registrations/:id/publish`
  - `POST /api/chatbridge/registrations/:id/disable`
  - `Authorization: Bearer <CHATBRIDGE_ADMIN_TOKEN>`
- Seed app manifests still live in:
  - `src/shared/chatbridge/approvedCatalogSnapshots.json`
- Reviewer publication records can layer published reviewed snapshots into the runtime catalog via:
  - `GET /api/chatbridge/catalog`
- Hosted environments should store registration requests in libsql via:
  - `CHATBRIDGE_REGISTRATION_DATABASE_URL`
  - `CHATBRIDGE_REGISTRATION_DATABASE_AUTH_TOKEN`
- Local file-backed registration storage is only intended for local development and requires:
  - `CHATBRIDGE_ALLOW_LOCAL_REGISTRATION_STORAGE=1`
- If you want to expose the internal reviewer UI in a controlled demo environment, set:
  - `CHATBRIDGE_ENABLE_INTERNAL_PLUGIN_REVIEW=true`
- Production app builds are promoted into:
  - `public/reviewed-apps/`
- The reviewed snapshot manifest is generated from the platform-approved catalog snapshot, not from a mutable app deployment.
- Saved provider logins are linked to the signed-in ChatBridge account in durable platform storage.
- Authenticated apps do not own provider OAuth. They request platform auth and platform capabilities through the bridge.
- Provider-backed app routes are server-enforced with short-lived signed app-session tokens.
- Production app snapshots are embedded only from exact approved origins, not from a broad host allowlist.
- The platform verifies an app manifest against its approved snapshot before embedding it and serves app iframes without `allow-same-origin`.

`pnpm build:web` now uses the committed reviewed production snapshots already checked into the platform repo.

If you intentionally want to rebuild reviewed snapshots from local sibling plugin repos before bundling the platform:

```bash
pnpm build:web:rebuild
```

To refresh reviewed production snapshots manually after changing an external app:

```bash
node scripts/prepare-reviewed-apps.mjs
```
