# Session Lifecycle Spec

## Purpose

App sessions are the link between the chat platform and an app's internal work. The session lifecycle must be explicit so refreshes, failures, and app switching behave predictably.

## Session Identity

Each app interaction gets a platform-issued `appSessionId`.

The same `appSessionId` is used by:

- the platform
- the embedded app
- the app's persistence layer

## Ownership Model

- The platform owns session metadata and lifecycle status.
- The app owns the session's internal working state.
- The chat transcript stores summaries, not full app state.

## Platform Session Record

For the early build, the platform should track:

- `appSessionId`
- `chatSessionId`
- `appId`
- `manifestVersion`
- `status`
- `created_at`
- `updated_at`
- latest summary
- latest error, if any

## Lifecycle States

The current platform uses a more explicit workspace state machine than the original early-build draft:

- `launching`
- `verifying`
- `loading`
- `ready`
- `active`
- `paused`
- `auth-required`
- `capability-pending`
- `timeout`
- `blocked`
- `error`
- `complete`

## Core Transitions

### Launch

1. User or chatbot chooses an app
2. Platform creates an app session
3. Platform opens the app workspace
4. Platform loads the iframe
5. Platform sends `platform.init`
6. App sends `app.ready`
7. Session becomes `ready`
8. Session becomes `active` once the app is visible and interactive

### Active Use

- App sends `app.state.update`
- Platform stores a compact summary
- Chatbot can reference that summary in follow-up turns

### Auth Pause

- App sends `auth.request`
- Platform marks session `auth-required` or `capability-pending`
- Platform completes auth or capability action
- Session returns to `active` or `error`

### Completion

- App sends `app.complete`
- Platform stores result summary
- Platform writes a concise result into the conversation
- Session becomes `complete`

### Failure

- App sends `app.error`, or iframe/app load fails
- Platform marks session `error`, `timeout`, or `blocked`
- Platform shows clear UI state and keeps chat usable

### Pause

- User closes chat or collapses the app session flow
- Platform marks session `paused`
- App keeps its own data

### Resume

- Platform restores the conversation and paused session
- Platform reopens the workspace
- App reloads using the same `appSessionId`

## Refresh Behavior

On refresh:

- the platform restores the current conversation
- the platform restores the most recent relevant app session
- the iframe is reinitialized with the same `appSessionId`
- the app restores its own state

## Close Behavior

Closing chat does not delete app state by default.

The default behavior is:

- platform marks session `paused`
- app retains its own session data
- user may resume later

## Chat Write-Back Rules

- Do not dump raw app state into the transcript
- Keep platform summaries compact
- Write back into chat at important milestones
- Always write back on completion

## Early Build Constraints

- Only one active visible app session at a time
- Sessions can exist in paused or completed state in the background
- The platform does not attempt multi-app concurrent live orchestration
