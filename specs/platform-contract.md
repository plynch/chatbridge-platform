# Platform Contract Spec

## Purpose

ChatBridge is a chat platform that hosts third-party educational apps inside the chat experience. The platform is responsible for discovery, routing, rendering, session orchestration, safety, and authentication. Apps are responsible for their own UI, logic, and app-specific state.

## Repo And Runtime Model

- Platform code lives in `repos/chatbridge-platform`
- The platform is the main submitted product and lives in `repos/chatbridge-platform`
- Third-party apps live in separate repos
- The platform loads approved apps into sandboxed iframes
- The active app renders in a dedicated app workspace above the composer
- Production serves reviewed app snapshots from the platform itself

## Core Responsibilities

The platform must allow approved apps to:

- register through an approved manifest snapshot
- define tool schemas the chatbot can discover
- render UI in the chat experience
- receive structured invocations
- signal completion
- maintain independent app state

The platform must also:

- keep chat state and history
- keep app session metadata
- route tool invocations
- store audit logs
- manage safety boundaries
- manage user auth and authenticated capabilities

## App Workspace UX

- When an app is active, it becomes the primary workspace
- The transcript can collapse down to a compact recent exchange
- The app workspace can close without deleting the session
- Only one app is visible at once
- A user can switch between apps within one conversation
- On completion, the app can hand control back to chat cleanly

## App Approval Model

- Apps are approved by TutorMeAI before they become discoverable
- The platform stores approved manifest snapshots for approved versions
- External apps are developed separately but promoted into platform-hosted reviewed snapshots for production
- Reviewed app snapshots are only embedded from their exact approved origin
- Reviewed app manifests must match their approved snapshot before the iframe is shown
- Reviewed app iframes run without `allow-same-origin`
- Apps do not get approved forever; versions are approved

## Manifest Contract

Required fields for the approved catalog snapshot:

- `id`
- `name`
- `description`
- `version`
- `runtime`
- `authType`
- `authProviders`
- `allowedCapabilities`
- `localUrl`
- `productionUrl`
- `presentation`
- `tools`

The platform resolves each approved catalog snapshot into the runtime manifest it actually embeds:

- `entryUrl`
- `origin`
- `allowedOrigins`

Each tool definition must include:

- `name`
- `description`
- `parameters` as JSON schema
- expected result shape or semantics

## Bridge Contract

The platform must support these message types:

- `platform.init`
- `app.ready`
- `tool.invoke`
- `app.state.update`
- `auth.request`
- `app.complete`
- `app.error`

### `platform.init`

Sent by the platform when the iframe is ready.

Payload should include:

- `appId`
- `appSessionId`
- `chatSessionId`
- `manifestVersion`
- tool schemas
- latest summary when available

### `app.ready`

Sent by the app once it is initialized and ready to receive work.

### `tool.invoke`

Sent by the platform to the app when the chatbot invokes an app tool.

Payload should include:

- `toolName`
- `invocationId`
- structured parameters in `args`
- `invokedAt`

### `app.state.update`

Sent by the app during an active session.

This is a compact summary, not a full state dump.

### `auth.request`

Sent by the app when it needs a platform-mediated authenticated capability.

### `app.complete`

Sent by the app when the task is complete.

Payload should include:

- completion summary
- a chat-friendly result string
- any structured result the platform should persist

### `app.error`

Sent by the app when the session cannot proceed normally.

## State Model

State is split into three layers:

- **Chat state:** platform-owned conversation history, tool invocation history, and chat-visible app summaries
- **App state:** app-owned live state and persistence
- **Session state:** shared `appSessionId`, with platform-owned lifecycle metadata and app-owned internal working state

Rules:

- the platform does not mirror full app state
- app context is summarized back into chat, not copied wholesale
- refresh should resume the active session
- closing chat pauses the session by default

## Authentication Model

- Provider logins are separate from app state
- The platform maintains an internal signed session cookie for privileged routes
- The platform mints short-lived signed app-session tokens for app-originated privileged routes
- Users manage saved provider logins in `Saved Logins`
- Authenticated app capabilities are mediated by the platform
- The platform stores and refreshes provider tokens inside the platform boundary
- Apps do not receive long-lived third-party credentials directly

For the early build:

- Google is the first saved provider
- Google Calendar reminder creation is the first privileged capability
- Vocab Builder and Math Defender are the first authenticated apps using that capability

Apps may only request providers listed in `authProviders` and capabilities listed in `allowedCapabilities`.

## Error Handling

The platform must degrade gracefully when:

- an iframe fails to load
- a remote manifest does not match its approved snapshot
- an app sends malformed messages
- a tool invocation times out
- auth is denied
- an app crashes mid-session

The conversation must remain usable even when an app fails.

## Acceptance Criteria

- the platform can load approved apps from manifest snapshots
- the chatbot can discover app tools at runtime
- the app workspace renders app UIs correctly
- apps can send state updates and completion signals
- app context persists across refreshes
- the user can switch across multiple apps in one conversation
- one authenticated app path works end to end
- provider-backed app routes are enforced on the server with app identity, not just in the browser bridge
