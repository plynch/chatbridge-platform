# ChatBridge Platform

This repository is the **platform shell** for ChatBridge, a K-12-focused AI chat product with an embedded app system.

This README is intentionally written for the **Gauntlet Early Submission** milestone, not for the inherited Chatbox project.

## Early Submission Status

ChatBridge currently demonstrates:

- a working chat surface
- a manifest-based plugin system
- multiple apps integrated through the same contract
- embedded app UI inside the platform workspace
- structured tool discovery and invocation
- app completion signaling back into chat
- app-owned state separate from chat state
- platform-owned auth and provider-backed capabilities
- an internal no-auth app: **Calculator**
- external apps: **Chess**, **Vocab Builder**, **Math Defender**

## Live System

- Production platform: [chatbridge-platform-web-production.up.railway.app](https://chatbridge-platform-web-production.up.railway.app)

## What This Repo Contains

This repo is the **host platform**. It is responsible for:

- approved app registration and catalog loading
- rendering the active app inside the workspace
- routing chatbot tool invocations into apps
- receiving app state updates and completion messages
- enforcing auth-provider and capability policy
- storing saved provider logins
- serving reviewed production app snapshots

## Plugin System Summary

ChatBridge is an **approval-based plugin platform**.

Each approved app declares a manifest that includes:

- app identity
- runtime type
- tool schemas
- auth providers
- allowed platform capabilities
- presentation metadata

The platform uses that contract to:

- expose tools to the chatbot
- launch the app from the Apps page
- embed the app UI
- validate provider/capability requests
- keep the chat aware of app progress

## Security Model

The main security decision we made during implementation was this:

**Production does not load mutable third-party app deployments directly for students.**

Instead:

- external apps are developed in separate repos
- candidate builds are reviewed
- approved builds are copied into platform-hosted reviewed snapshots
- production serves those reviewed snapshots from this repo

That means safety does not depend on iframes alone. It depends on:

- approved manifests
- exact reviewed origins
- sandboxed iframes
- provider allowlists
- capability allowlists
- platform-owned auth
- versioned reviewed app promotion

## Current App Types

ChatBridge currently covers the required app patterns:

1. **Internal / no-auth**
   - Calculator
2. **External / public**
   - Chess
3. **External / authenticated**
   - Vocab Builder
   - Math Defender

## Key Docs

Start here:

- [Docs index](./docs/README.md)
- [ChatBridge architecture](./docs/chatbridge-architecture.md)
- [ChatBridge plugin API](./docs/chatbridge-plugin-api.md)
- [Local setup](./docs/chatbridge-local-setup.md)

Project-facing design and submission docs:

- [Plugin system design](../PLUGIN_SYSTEM_DESIGN.md)
- [Demo script](../DEMO_SCRIPT.md)
- [AI cost analysis](../AI_COST_ANALYSIS.md)

Specs used during implementation:

- [Platform contract spec](../specs/platform-contract.md)
- [Auth capabilities spec](../specs/auth-capabilities.md)
- [Session lifecycle spec](../specs/session-lifecycle.md)
- [Platform UI shell spec](../specs/platform-ui-shell.md)
- [Developer workflow spec](../specs/developer-workflow.md)
- [Chess spec](../specs/chess.md)
- [Vocab Builder spec](../specs/vocab-builder.md)
- [Math Defender spec](../specs/math-defender.md)

## Related Repos

External apps are maintained in separate repos:

- Chess
- Vocab Builder
- Math Defender

This platform repo contains the **reviewed production snapshots** that are actually served in production.

## Honest MVP Boundary

For early submission, the plugin system is real, but it is still **approval-based**, not a fully open self-serve marketplace.

That is a deliberate choice for a K-12 product:

- self-serve registration intake exists
- publication still requires approval
- every production app update is treated as a new reviewed version

## Local Build

From the workspace root, the most reliable platform build command is:

```bash
./scripts/with-node22.sh bash -lc 'corepack enable >/dev/null 2>&1 && cd repos/chatbridge-platform && pnpm run build:web'
```

## Submission Note

If you are reviewing this repo for early submission, the most important files are:

- this README
- [docs/chatbridge-architecture.md](./docs/chatbridge-architecture.md)
- [docs/chatbridge-plugin-api.md](./docs/chatbridge-plugin-api.md)
- [../PLUGIN_SYSTEM_DESIGN.md](../PLUGIN_SYSTEM_DESIGN.md)
- [../DEMO_SCRIPT.md](../DEMO_SCRIPT.md)
