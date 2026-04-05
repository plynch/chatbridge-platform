# ChatBridge Testing and Verification

## Purpose

This document describes the verification layers that matter for the ChatBridge final submission.

The goal is not generic coverage. The goal is confidence in the actual platform promise:

- chat launches approved apps correctly
- apps render inside the workspace
- apps report state and completion back into chat
- platform-owned Google-backed reminders work
- reviewed production snapshots stay reproducible across repos

## Repo-Level Build Checks

From clean repos, these commands should pass:

### Final release candidate

```bash
cd repos/chatbridge-platform
pnpm verify:release-candidate
```

What this verifies:

- the platform repo is clean
- the sibling third-party app repos are clean
- the platform web shell still builds from committed reviewed snapshots

This is the safest pre-submit cut check because it rejects “works on my laptop, still in the working tree” release states.

### Platform

```bash
cd repos/chatbridge-platform
pnpm --config.engine-strict=false build:web
```

What this verifies:

- the platform web shell builds
- the build uses the committed reviewed snapshots already checked into the platform repo
- submission packaging does not depend on the state of sibling plugin repos

If you intentionally want to rebuild all three external app repos into fresh reviewed snapshots before the platform bundle is produced:

```bash
cd repos/chatbridge-platform
pnpm --config.engine-strict=false build:web:rebuild
```

Use this only when you explicitly want the platform bundle to reflect local sibling plugin repo changes.

### Chess

```bash
cd repos/chatbridge-plugin-chess
pnpm build
pnpm capture:snapshots
```

Chess now has a lightweight embed-layout gate for the opening and midgame sidebar states that matter most to the demo.

### Vocab Builder

```bash
cd repos/chatbridge-plugin-vocab-builder
pnpm build
pnpm capture:snapshots
```

Vocab Builder now has a lightweight embed-layout gate for study, review, and deck-complete states so the definition-first workspace does not regress.

### Math Defender

```bash
cd repos/chatbridge-plugin-math-defender
pnpm build
pnpm capture:snapshots
```

Math Defender has the strictest current visual gate because it is the most layout-sensitive app in the embedded workspace.

## Current Verification Layers

### 1. Reviewed snapshot rebuild

The default final-submission platform build runs:

```bash
pnpm run sync:reviewed-apps:committed
```

That does **not** rebuild sibling plugin repos. It uses the reviewed snapshots already committed under:

- `public/reviewed-apps/chess`
- `public/reviewed-apps/vocab-builder`
- `public/reviewed-apps/math-defender`

This is the release-safe path because submission packaging does not depend on dirty sibling worktrees.

If you intentionally want to refresh those snapshots from local sibling repos, use:

```bash
pnpm run sync:reviewed-apps
```

That rebuild path is useful during development, but it is not the default final-submission packaging path.

### 2. Runtime manifest verification

Before a reviewed remote app is embedded, the platform fetches the app's colocated `manifest.json` and verifies:

- identity
- version
- runtime
- auth providers
- allowed capabilities
- normalized tool schemas
- approved runtime origin

This is one of the most important trust-and-safety checks in the system.

### 3. App-session and capability enforcement

Provider-backed routes require:

- a valid ChatBridge session
- an approved app session
- a short-lived signed app-session token
- manifest allowlist checks for provider and capability usage

### 4. Visual regression gate for Math Defender

Math Defender captures deterministic embed-viewport screenshots for:

- `menu`
- `active`
- `critical`
- `game-over`

The snapshot script fails if the game HUD, overlays, utility strip, or playfield crowd or overlap one another.

## Required Final Submission Smoke Tests

These are the must-pass manual flows before recording or submitting:

1. **Platform shell**
- open the home page
- verify the conversation list works
- verify deleting the final conversation returns to home

2. **Apps catalog**
- open `Apps`
- verify Calculator, Chess, Vocab Builder, and Math Defender are visible

3. **Calculator**
- launch from the Apps page
- do one calculation
- close cleanly back to chat

4. **Chess**
- launch from chat
- start a game
- make at least one move
- ask the chatbot what to do next
- verify move history and board state are reflected in chat follow-up

5. **Vocab Builder**
- launch from chat
- study one or two terms
- verify the app stays open when a deck completes
- verify `I'm done studying` is the explicit exit back to chat
- create a Google-backed reminder if Google access is ready

6. **Math Defender**
- launch from chat
- start a run
- answer right and wrong at least once
- verify wall damage changes visibly
- verify the reminder utility appears as a support action, not as gameplay UI

7. **Account and Saved Logins**
- verify ChatBridge account sign-in is explicit
- verify Google access can be refreshed in `Saved Logins`
- verify third-party apps do not own OAuth themselves

8. **Registration and review**
- verify the public intake API exists
- verify reviewer-only read/review/publish/disable endpoints exist
- verify only published reviewed apps enter the runtime catalog

## What Counts as a Pass

For the final submission, a flow passes only if:

- the app opens from the approved catalog
- the workspace does not show a blank or stuck iframe
- the user can complete the primary task
- the app can return cleanly to chat
- any Google-backed reminder path either works or fails with a clear platform-owned recovery message

## Current Gaps

The verification story is good enough for the final submission, but it is important to be honest about the remaining gaps:

- Math Defender still has the strictest and most detailed layout gate; Chess and Vocab use lighter deterministic embed screenshot checks rather than the same depth of HUD/playfield assertions
- there is no single CI job yet that runs the full cross-repo web build plus browser smoke flows
- there is no real load-test harness yet for the `10,000` simultaneous-request scenario raised in grader feedback

## Next Improvements After Submission

- deepen the Chess and Vocab layout gates to include more edge states and interaction coverage
- add a lightweight browser smoke suite for the core chat -> app -> completion loops
- add a simple concurrency test for app-session token issuance and Google capability endpoints
- separate the largest frontend chunks so cold-start performance improves under load
