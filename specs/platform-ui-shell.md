# Platform UI Shell Spec

## Purpose

The platform UI shell is the chat experience plus the embedded app workspace. It must preserve the feel of a normal chat product while making third-party apps feel native to the conversation.

## Primary Layout

The main layout should keep three persistent regions:

- header
- chat transcript
- composer

The active app should appear in a dedicated workspace above the compact transcript and composer.

## Layout Rules

- The app workspace is closed by default when no app is active.
- The app workspace becomes the primary surface when active.
- The composer remains visible when the panel is open.
- A compact recent exchange remains visible below the app when needed.
- The workspace should not look like a developer console or admin shell.

## Workspace States

- `closed`
- `opening`
- `open`
- `verifying`
- `error`

## Workspace Header

The workspace header should be minimal. It may show:

- app name
- session status
- return-to-chat control when useful

Optional later additions:

- quick app switcher
- resize presets

## Embedded App Frame

- The app UI is loaded in a sandboxed iframe.
- The iframe should use only approved origins from the manifest snapshot.
- The frame should receive platform initialization data only after the platform session exists.
- Load failures should render a clear platform-owned error state.

## User Experience Expectations

- Starting an app should feel like opening a tool inside the conversation, not navigating away from chat.
- A student should be able to ask the chatbot a question while the app is still active.
- Completion should feel like handing the result back into the conversation.
- Switching between apps should not require reloading the whole page.
- Home and Apps pages should feel like a kid-friendly learning hub, not inherited chatbot admin UI.

## Early Build Constraints

- Only one active visible app workspace at a time
- No floating windows
- No multi-panel layout
- No app-specific layout exceptions

## Likely Platform Touchpoints

Based on the current platform codebase, the first likely cut points are:

- `src/renderer/routes/session/$sessionId.tsx`
- `src/renderer/components/chat/*`
- `src/renderer/stores/uiStore.ts`

The first implementation should keep the layout change as local as possible to the session route and app-dock components.
