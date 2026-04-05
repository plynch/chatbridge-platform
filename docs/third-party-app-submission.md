# Third-Party App Submission Guide

This guide is for **third-party app developers and their coding agents**.

If you want to build a ChatBridge-compatible app, there are only four things you need to get right:

1. expose a valid `manifest.json`
2. implement the ChatBridge message bridge
3. let the platform own auth and privileged capabilities
4. submit your manifest URL for review

You do **not** need to edit the ChatBridge platform repo just to submit an app.

## The 60-second version

Build a web app that can run at a stable origin, host `manifest.json` on that same origin, declare at least one tool, implement the bridge events below, and submit the manifest URL to:

- `POST /api/chatbridge/registrations`

Your app is **not** immediately visible to students after submission. ChatBridge uses an approval-based workflow:

- developer submits manifest
- reviewer approves or rejects it
- approved app is published to a reviewed platform-hosted snapshot
- published app can later be disabled if needed

## What ChatBridge expects

ChatBridge supports approved third-party learning apps that:

- run as a **remote** web app
- render their own UI inside the ChatBridge workspace
- declare their tools in a manifest
- communicate with the platform through a small `postMessage` bridge
- let the platform own auth and provider-backed capabilities

ChatBridge does **not** expect you to:

- patch the host repo just to submit your app
- run raw Google OAuth inside the app iframe
- store refresh tokens in your own app code
- ship straight to students without approval

## Fast path for coding agents

Use this sequence exactly:

1. Build a web app that runs at a stable origin.
2. Host `manifest.json` on the same origin as the app entrypoint.
3. Declare at least one tool in the manifest.
4. Implement the minimum bridge lifecycle:
   - receive `platform.init`
   - receive `tool.invoke`
   - send `app.ready`
   - send `app.state.update`
   - send `app.complete`
5. If you need Google-backed reminders, request them through the platform:
   - `auth.request`
   - `capability.request`
6. Smoke test locally.
7. Submit the manifest URL through `POST /api/chatbridge/registrations`.
8. Treat every behavior-changing production update as a new reviewable version.

## Manifest contract

Your app must expose a `manifest.json` that matches the platform contract.

Start with:

- [example manifest](./examples/chatbridge-manifest.example.json)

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

### Currently accepted values

Current registration validation accepts:

- `runtime`: `remote`
- `authType`: `external-public` or `external-authenticated`
- `authProviders`: `google`, `microsoft`
- `allowedCapabilities`: `google-calendar.create-reminder`

### Hard validation rules

The current registration validator rejects your manifest if:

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

That means tool design matters more than your internal component structure.

Good tools:

- represent one clear user intent
- use stable, descriptive names
- keep parameters small and structured
- leave detailed choice to the app UI when possible

Bad tools:

- giant kitchen-sink parameter objects
- requiring the model to guess UI-only details
- exposing internal state mutations as separate tools

### Good examples

- `chess_start_game`
- `vocab_builder_start_session`
- `math_defender_start_run`

### Tool schema tips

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

Your app UI should say things like:

- `Add study time to Google Calendar`
- `Error connecting to Google Calendar`

It should **not** say:

- `Connect Google`
- `Reconnect Google`

Those flows belong to the platform, not the app iframe.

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

- [Local setup](./chatbridge-local-setup.md)
- [Plugin API](./chatbridge-plugin-api.md)

## Submit for review

Third-party apps submit themselves through the public intake API.

Start with:

- [example submission payload](./examples/chatbridge-registration-submission.example.json)

Endpoint:

- `POST /api/chatbridge/registrations`

Example:

```bash
curl -X POST https://chatbridge-platform-web-production.up.railway.app/api/chatbridge/registrations \
  -H 'content-type: application/json' \
  -d @docs/examples/chatbridge-registration-submission.example.json
```

### What happens after submission

A registration moves through these states:

- `pending`
- `approved`
- `rejected`
- `published`
- `disabled`

Key point:

- intake is self-serve
- publication is review-gated
- the thing that gets promoted is a **reviewed platform-hosted snapshot**, not your mutable live app URL

## Versioning rules

Treat every production behavior change as a versioned change.

In practice:

- bump `manifest.version`
- resubmit if the reviewed version is no longer the one you want promoted
- do not assume a changed deployment under the same manifest version will be accepted

If an approved or published app changes behavior without a matching reviewed snapshot, the platform can reject it at launch.

## Definition of done

Your app is submission-ready when all of these are true:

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

- [Chess manifest](https://github.com/plynch/chatbridge-plugin-chess/blob/main/public/manifest.json)
- [Vocab Builder manifest](https://github.com/plynch/chatbridge-plugin-vocab-builder/blob/main/public/manifest.json)
- [Math Defender manifest](https://github.com/plynch/chatbridge-plugin-math-defender/blob/main/public/manifest.json)

## Related source of truth

- [ChatBridge plugin API](./chatbridge-plugin-api.md)
- [Registration review verification](../submission/REGISTRATION_REVIEW_VERIFICATION.md)
- [Bridge contract](../src/shared/chatbridge/contract.ts)
- [Server review and capability routes](../server/web-server.mjs)
