# ChatBridge Platform

This repository is the **platform shell** for ChatBridge, a K-12-focused AI chat product with an embedded app system.

This README is intentionally written for the **Gauntlet final submission** and focuses on ChatBridge rather than the inherited Chatbox project.

## Final Submission Status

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
- reviewer approval and reviewed snapshot publication
- rendering the active app inside the workspace
- routing chatbot tool invocations into apps
- receiving app state updates and completion messages
- enforcing auth-provider and capability policy
- maintaining explicit ChatBridge account state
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

Registration is now strong in two stages:

- public self-serve intake
- admin approval, rejection, and reviewed-snapshot publication

Publication still stays approval-based for K-12 safety.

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
- persisted audit records for privileged capability and reviewer actions, stored in platform-controlled persistence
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
- [Third-party app submission guide](./docs/third-party-app-submission.md)
- [Local setup](./docs/chatbridge-local-setup.md)

This repo's authoritative ChatBridge docs are the files above.

If you are building a third-party app for ChatBridge, the fastest onboarding doc is:

- [Third-party app submission guide](./docs/third-party-app-submission.md)

For the final submission, the full submission bundle also includes:

- [Plugin system design](./submission/PLUGIN_SYSTEM_DESIGN.md)
- [Demo script](./submission/DEMO_SCRIPT.md)
- [AI cost analysis](./submission/AI_COST_ANALYSIS.md)
- [Registration review verification](./submission/REGISTRATION_REVIEW_VERIFICATION.md)
- [Implementation plan](./submission/IMPLEMENTATION_PLAN.md)
- [Agent handoff / guardrails](./AGENTS.md)

Implementation specs used during the build:

- [Platform contract spec](./specs/platform-contract.md)
- [Auth capabilities spec](./specs/auth-capabilities.md)
- [Session lifecycle spec](./specs/session-lifecycle.md)
- [Platform UI shell spec](./specs/platform-ui-shell.md)
- [Developer workflow spec](./specs/developer-workflow.md)
- [Chess spec](./specs/chess.md)
- [Vocab Builder spec](./specs/vocab-builder.md)
- [Math Defender spec](./specs/math-defender.md)

Build planning artifacts:

- [Platform build stages](./plans/platform-build-stages.md)
- [Chess build stages](./plans/chess-build-stages.md)
- [Vocab Builder build stages](./plans/vocab-builder-build-stages.md)
- [Math Defender build stages](./plans/math-defender-build-stages.md)

## Related Repos

External apps are maintained in separate repos:

- Chess
- Vocab Builder
- Math Defender

This platform repo contains the **reviewed production snapshots** that are actually served in production.

## Scalability Note

The current system is strong for the final demo and a small pilot. If ChatBridge had to handle `10,000` simultaneous requests, the likely bottlenecks would be:

- host chat inference and outbound model streaming
- app-session and provider-backed capability routes
- cold-start performance for the heaviest reviewed app bundles

The reviewed app snapshots themselves are static assets and are much easier to scale behind CDN caching than the chat and capability hot paths.

## Honest Platform Boundary

For the final submission, the plugin system is real, but it is still **approval-based**, not a self-publishing third-party ecosystem.

That is a deliberate choice for a K-12 product:

- self-serve registration intake exists
- publication still requires approval
- every production app update is treated as a new reviewed version

## Reviewer Proof Path

The review/publish workflow is intentionally not exposed in the normal student-facing product chrome.

If you need to verify that workflow quickly for grading, use:

- [Registration review verification](./submission/REGISTRATION_REVIEW_VERIFICATION.md)
- [ChatBridge plugin API](./docs/chatbridge-plugin-api.md)

Those documents show both:

- the admin API proof path
- the optional internal reviewer UI flag for a controlled demo environment

## Local Build

From the workspace root, the safest platform build command is:

```bash
./scripts/with-node22.sh bash -lc 'corepack enable >/dev/null 2>&1 && cd repos/chatbridge-platform && pnpm run build:web'
```

If you want the stricter final-submission cut check first, use:

```bash
./scripts/with-node22.sh bash -lc 'corepack enable >/dev/null 2>&1 && cd repos/chatbridge-platform && pnpm run verify:release-candidate'
```

That command fails if the platform repo or any sibling third-party app repo still has uncommitted changes.

If you intentionally want to rebuild reviewed snapshots from local sibling plugin repos before bundling the platform, use:

```bash
./scripts/with-node22.sh bash -lc 'corepack enable >/dev/null 2>&1 && cd repos/chatbridge-platform && pnpm run build:web:rebuild'
```

## Submission Note

If you are reviewing this repo for the final submission, the most important files are:

- this README
- [docs/chatbridge-architecture.md](./docs/chatbridge-architecture.md)
- [docs/chatbridge-plugin-api.md](./docs/chatbridge-plugin-api.md)
- [docs/chatbridge-local-setup.md](./docs/chatbridge-local-setup.md)
- [docs/README.md](./docs/README.md)
- [submission/PLUGIN_SYSTEM_DESIGN.md](./submission/PLUGIN_SYSTEM_DESIGN.md)
- [submission/DEMO_SCRIPT.md](./submission/DEMO_SCRIPT.md)
- [submission/AI_COST_ANALYSIS.md](./submission/AI_COST_ANALYSIS.md)
