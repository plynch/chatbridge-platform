# ChatBridge Architecture

## Platform responsibilities

The platform owns:

- chat history
- tool routing
- approved app catalog
- iframe embedding
- app session lifecycle
- completion signaling
- saved provider logins
- internal signed platform session cookies
- provider-backed capabilities like Google Calendar reminders

## App responsibilities

Each app owns:

- its own UI
- its own internal state
- its own repo and development workflow
- app-specific gameplay or study logic

Current apps:

- Calculator
- Chess
- Vocab Builder
- Math Defender

The current trust tiers are:

- bundled first-party apps shipped with the platform
- approved external apps developed separately and embedded through the contract

Registration is now split into two stages:

- self-serve intake through the registration API
- human approval before the app reaches the approved catalog

Reviewer reads are admin-gated. Public registration is intake-only.

Development uses separate app repos and local or staging app servers. Production serves approved reviewed snapshots from the platform under `public/reviewed-apps/...`.

Resolved reviewed app runtimes are only embedded from their exact approved origin, their manifest is verified against the platform's approved snapshot before the iframe is shown, and the iframe runs without `allow-same-origin`.

## Runtime model

1. The chatbot chooses a tool from the approved app catalog.
2. The platform opens the matching app in the workspace.
3. The platform sends `platform.init`.
4. The platform sends `tool.invoke` when the model chooses a tool.
5. The app sends state updates during the session.
6. The app sends `app.complete` when it finishes.
7. The platform writes a normal assistant follow-up into chat.

## State model

Chat state lives in the platform.

App state lives in the app.

Session state is shared by `appSessionId`:

- the platform stores session metadata, summaries, status, and invocation history
- the app stores the real working state for the activity

## Auth model

Platform session:

- the platform maintains an internal signed shell session cookie
- provider-backed flows can establish or refresh that session without exposing a separate user-facing "ChatBridge account" concept

Authenticated app capabilities:

- apps do not run provider OAuth themselves
- apps request `auth.request` and `capability.request` through the bridge
- the platform owns provider OAuth, token refresh, and privileged actions
- provider-backed actions require a valid platform session
- provider-backed app routes also require a short-lived signed app-session token
- each app manifest declares which providers and capabilities it is allowed to use

This keeps privileged access in the platform boundary instead of spreading it across plugins.

## Production delivery model

- development: external apps run from their own repos and app servers
- review: candidate builds can still be tested as separate deployments
- production: approved builds are copied into the platform and served as reviewed snapshots

The platform build now syncs those reviewed snapshots automatically before `build:web`, so production releases do not depend on a separate manual copy step.

This is the child-safety boundary that prevents the production host from loading mutable third-party app code directly.
