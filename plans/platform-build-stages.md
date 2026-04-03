# Platform Build Stages

## Goal

Turn the Chatbox repo into the ChatBridge platform with the smallest set of changes needed to support the contract and three apps.

## Stage 0. Local Boot

- install dependencies with `scripts/pnpm22.sh`
- confirm the platform runs locally
- identify the web development command we will use during iteration

Likely commands:

- `scripts/pnpm22.sh dev:web`
- `scripts/pnpm22.sh check`
- `scripts/pnpm22.sh lint`

## Stage 1. Add App Shell State

Create platform-owned UI and session primitives for embedded apps.

Likely touchpoints:

- `src/renderer/stores/uiStore.ts`
- new app-session store under `src/renderer/stores/`
- new shared types under `src/shared/types` or a platform-local type module

Deliverables:

- active app panel state
- current app session metadata
- panel open/collapse state

## Stage 2. Add Bottom Dock Components

Create platform UI components for the embedded app area.

Likely touchpoints:

- new `src/renderer/components/chat/AppDock.tsx`
- new `src/renderer/components/chat/AppFrame.tsx`
- `src/renderer/routes/session/$sessionId.tsx`

Deliverables:

- resizable bottom panel
- app header
- iframe load state
- basic error state

## Stage 3. Add Manifest Registry

Introduce a local approved app registry model.

Likely touchpoints:

- new registry module under `src/renderer/packages/` or `src/shared/`
- manifest snapshot data file for local development

Deliverables:

- load approved manifests
- resolve app by `app_id`
- provide iframe URL, tool definitions, and auth metadata

## Stage 4. Add Bridge Contract

Implement platform-side bridge handling.

Likely touchpoints:

- `AppFrame` / app host component
- new bridge utilities
- app session store

Deliverables:

- send `platform.init`
- receive `app.ready`
- receive `app.state.update`
- receive `app.complete`
- receive `app.error`
- support `auth.request`

## Stage 5. Add Tool Routing Integration

Connect approved app tools to the chat flow.

Likely touchpoints:

- session submission / generation path
- dynamic tool schema injection path
- conversation follow-up write-back logic

Deliverables:

- chat can choose and invoke app tools
- platform opens app panel when appropriate
- completion writes a concise result back into chat

## Stage 6. Add Session Persistence

Persist the parts of app usage the platform owns.

Deliverables:

- app session metadata persisted
- latest summaries persisted
- refresh resumes active session
- close chat pauses session

## Stage 7. Add Auth Capability Path

Deliverables:

- Google auth bootstrapped in platform
- reminder capability callable from Vocab Builder
- success and failure surfaced in UI and chat

## Stage 8. Hardening

Deliverables:

- load failure handling
- malformed message handling
- timeout handling
- ambiguous routing behavior
- refusal behavior for unrelated requests
