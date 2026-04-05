# ChatBridge Platform

ChatBridge is a K-12-focused AI chat platform that can launch approved third-party apps inside the conversation.

This repo is the **host platform**. It owns:

- the chat shell
- the approved app catalog
- app embedding and session orchestration
- tool discovery and invocation routing
- platform-owned auth and provider-backed capabilities
- reviewed production snapshots for approved third-party apps

## Live System

- Production: [chatbridge-platform-web-production.up.railway.app](https://chatbridge-platform-web-production.up.railway.app)

## What It Demonstrates

- manifest-based app registration and approval
- embedded app UI inside the chat workspace
- structured tool invocation from chat into apps
- app-owned state with platform-visible summaries
- completion signaling back into chat
- internal no-auth app support
- external public app support
- external authenticated app support

Current app categories:

1. `Internal / no-auth`: Calculator
2. `External / public`: Chess
3. `External / authenticated`: Vocab Builder, Math Defender

## Safety Model

Production does **not** load mutable third-party deployments directly for students.

Instead:

- apps submit a manifest for review
- approved versions are promoted into platform-hosted reviewed snapshots
- the platform verifies the runtime manifest against the approved snapshot before embedding
- reviewed apps run in sandboxed iframes
- privileged provider-backed actions stay inside the platform boundary

## Start Here

- [Docs index](./docs/README.md)
- [ChatBridge architecture](./docs/chatbridge-architecture.md)
- [Plugin API](./docs/chatbridge-plugin-api.md)
- [Third-party app submission guide](./docs/third-party-app-submission.md)
- [Local setup](./docs/chatbridge-local-setup.md)

Final-submission docs:

- [Plugin system design](./submission/PLUGIN_SYSTEM_DESIGN.md)
- [Demo script](./submission/DEMO_SCRIPT.md)
- [AI cost analysis](./submission/AI_COST_ANALYSIS.md)
- [Registration review verification](./submission/REGISTRATION_REVIEW_VERIFICATION.md)

## Local Build

Use Node 22.

From this repo root:

```bash
pnpm install
pnpm run verify:release-candidate
```

Useful commands:

```bash
pnpm run dev:web
pnpm run build:web
pnpm run build:web:rebuild
```

Notes:

- `build:web` uses the committed reviewed snapshots already checked into `public/reviewed-apps`
- `build:web:rebuild` refreshes reviewed snapshots from local sibling plugin repos before bundling
- `verify:release-candidate` fails if this repo or the sibling plugin repos are dirty

## Related App Repos

- Chess
- Vocab Builder
- Math Defender

## Honest Boundary

This is an **approval-based** plugin system, not a self-publishing app marketplace.

That is deliberate for a K-12 product:

- self-serve intake exists
- publication still requires review
- every production app update is treated as a new reviewed version
