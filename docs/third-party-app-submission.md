# Third-Party App Submission Guide

This guide is written for **third-party app developers and their coding agents**.

The goal is simple:

- build a ChatBridge-compatible app
- expose a valid `manifest.json`
- use the platform bridge correctly
- submit the app for review without editing the platform repo

If you only read one file before building a plugin, read this one.

## What ChatBridge expects

ChatBridge supports approved third-party learning apps that:

- run as a **remote** web app
- render their own UI inside the ChatBridge workspace
- declare tools through a manifest
- communicate with the platform through a small `postMessage` bridge
- let the platform own auth and privileged provider-backed actions

The platform does **not** expect you to:

- patch the ChatBridge host repo just to submit your app
- run your own Google OAuth inside the app
- hold provider refresh tokens inside your app code
- publish straight to students without approval

## Fast path for agents

Use this sequence exactly:

1. Build a web app that can run at a stable origin.
2. Host `manifest.json` on the same origin as the app entrypoint.
3. Declare at least one tool in the manifest.
4. Implement the ChatBridge message bridge:
   - receive `platform.init`
   - receive `tool.invoke`
   - send `app.ready`
   - send `app.state.update`
   - send `app.complete` when the study/game flow is truly done
5. If you need Google-backed reminders, request them through the platform:
   - `auth.request`
   - `capability.request`
6. Smoke test locally.
7. Submit the manifest URL through `POST /api/chatbridge/registrations`.
8. Treat every behavior-changing production update as a new reviewable version.

## Required manifest contract

Your app must expose a `manifest.json` that matches the platform contract.

Use the example in:

- [examples/chatbridge-manifest.example.json](./examples/chatbridge-manifest.example.json)

### Required fields

Your manifest must include:

- `id`
- `name`
- `description`
- `version`
- `runtime`
- `authType`
- `authProviders`
- `allowedCapabilities`
- `entryUrl`
- `origin`
- `allowedOrigins`
- `suggestedDockHeight`
- `presentation`
- `tools`

### Allowed values

Current platform validation only accepts:

- `runtime`: `remote`
- `authType`: `external-public` or `external-authenticated`
- `authProviders`: `google`, `microsoft`
- `allowedCapabilities`: `google-calendar.create-reminder`

### Hard validation rules

The current registration validator will reject your manifest if:

- `manifestUrl` is not `https`, unless you are on localhost during development
- `runtime` is not `remote`
- `authType` is not one of the supported third-party values
- `entryUrl` resolves to a different origin than `manifestUrl`
- `suggestedDockHeight` is not a positive number
- `tools` is empty
- an unsupported auth provider is declared
- an unsupported capability is declared

Important implication:

- `manifest.json` and your app entrypoint must live on the **same origin**

## Tool design guidance

The chatbot only sees the tools you declare in the manifest.

That means your tool design matters more than your internal UI architecture.

Good tool design:

- exposes one clear user intent
- uses a stable, descriptive tool name
- keeps parameters small and structured
- leaves detailed choice to the app UI when possible

Bad tool design:

- giant kitchen-sink parameter objects
- requiring the model to guess UI-only details
- exposing internal state mutations as separate tools

### Good examples

- `chess_start_game`
- `vocab_builder_start_session`
- `math_defender_start_run`

### Tool schema tips for agents

- prefer `type: "object"`
- set `additionalProperties: false`
- use enums where the choice set is known
- keep optional fields truly optional
- do not require parameters the app can ask for interactively

## Bridge lifecycle

Your app should behave like a guest inside ChatBridge, not a separate shell.

### Platform -> app

Expect to receive:

- `platform.init`
- `tool.invoke`
- `auth.status`
- `capability.result`

### App -> platform

Your app should send:

- `app.ready`
- `app.state.update`
- `app.complete`
- `app.error`
- `auth.request`
- `capability.request`

### Minimum expected behavior

At minimum:

1. send `app.ready` once the UI is usable
2. respond to `tool.invoke`
3. send compact `app.state.update` summaries while the user is working
4. send `app.complete` only when the user is actually done

Do **not** auto-complete just because a local sub-step finished if the student is likely to keep studying or playing.

## Auth and capabilities

ChatBridge owns platform identity and provider-backed capabilities.

Your app should treat provider access like this:

- ask the platform for provider status
- reflect the result in your UI
- request approved capabilities from the platform
- never run raw provider OAuth inside the third-party app

### Current pattern

If your app wants reminders:

- declare `authProviders: ["google"]`
- declare `allowedCapabilities: ["google-calendar.create-reminder"]`
- ask for provider status with `auth.request`
- request reminder creation with `capability.request`

Your app UI should say something like:

- `Add study time to Google Calendar`
- `Error connecting to Google Calendar`

It should **not** say:

- `Connect Google`
- `Reconnect Google`

Those flows belong to the platform, not the third-party app.

## Local development checklist

Recommended local setup:

1. run ChatBridge locally
2. run your app locally on its own port
3. point `entryUrl` at your local app server
4. verify the app opens in ChatBridge
5. verify `platform.init` and `tool.invoke` arrive
6. verify `app.ready`, `app.state.update`, and `app.complete` are emitted
7. if you use Google-backed reminders, verify the capability flow through the platform

Related docs:

- [chatbridge-local-setup.md](./chatbridge-local-setup.md)
- [chatbridge-plugin-api.md](./chatbridge-plugin-api.md)

## Submission workflow

Third-party apps submit themselves through the public intake API.

Use the example payload in:

- [examples/chatbridge-registration-submission.example.json](./examples/chatbridge-registration-submission.example.json)

Endpoint:

- `POST /api/chatbridge/registrations`

Example:

```bash
curl -X POST https://chatbridge-platform-web-production.up.railway.app/api/chatbridge/registrations \
  -H 'content-type: application/json' \
  -d @docs/examples/chatbridge-registration-submission.example.json
```

### What happens after submission

A registration record moves through these states:

- `pending`
- `approved`
- `rejected`
- `published`
- `disabled`

Public intake is self-serve.

Publication is approval-based.

That means:

- your app can submit itself without a platform code edit
- a reviewer still decides whether it becomes available to students
- a reviewed snapshot is what gets promoted, not your mutable live production URL

## Versioning rules

Treat every production behavior change as a versioned change.

In practice:

- bump `manifest.version`
- resubmit if the reviewed version is no longer the one you want promoted
- do not assume a changed deployment under the same manifest version will be accepted

If an approved or published app changes behavior without a matching reviewed snapshot, the platform can reject it at launch.

## Definition of done

A third-party app is submission-ready when all of these are true:

1. `manifest.json` is valid
2. `entryUrl` and `manifestUrl` share the same origin
3. at least one tool is declared
4. the app opens correctly inside the ChatBridge workspace
5. the app sends `app.ready`
6. the app sends useful `app.state.update` summaries
7. the app sends `app.complete` only when the user is actually done
8. provider-backed features go through the platform bridge
9. the app does not own Google OAuth
10. the app can be submitted through `POST /api/chatbridge/registrations`

## Recommended examples to study

Current reference apps:

- Chess:
  - `/Users/patrick/Code/gauntlet/7-chat-bridge/repos/chatbridge-plugin-chess/public/manifest.json`
- Vocab Builder:
  - `/Users/patrick/Code/gauntlet/7-chat-bridge/repos/chatbridge-plugin-vocab-builder/public/manifest.json`
- Math Defender:
  - `/Users/patrick/Code/gauntlet/7-chat-bridge/repos/chatbridge-plugin-math-defender/public/manifest.json`

## Related source of truth

- [ChatBridge plugin API](./chatbridge-plugin-api.md)
- [Registration review verification](../submission/REGISTRATION_REVIEW_VERIFICATION.md)
- `/Users/patrick/Code/gauntlet/7-chat-bridge/repos/chatbridge-platform/src/shared/chatbridge/contract.ts`
- `/Users/patrick/Code/gauntlet/7-chat-bridge/repos/chatbridge-platform/server/web-server.mjs`
