# ChatBridge Architecture

## Platform responsibilities

The platform owns:

- chat history
- tool routing
- approved app catalog
- registration intake and review workflow
- iframe embedding
- app session lifecycle
- completion signaling
- ChatBridge account state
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

Reviewer actions are admin-gated. Public registration is intake-only, but reviewers can now approve, reject, and publish a reviewed snapshot through the platform workflow.
Published apps can also be disabled through the same admin-gated workflow if a reviewed app needs to be revoked quickly.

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

Platform account:

- the platform maintains a real ChatBridge account/session
- Google is the first platform sign-in provider, but the account model is provider-agnostic
- the UI now exposes explicit account sign-in/sign-out state in the shell and in Settings
- the signed shell session cookie is transport for that account session, not the full identity story by itself

Saved Logins:

- saved provider logins stay separate from the ChatBridge account
- they are linked to the signed-in ChatBridge account in durable storage
- approved apps can ask the platform to use those logins for privileged actions like Google Calendar reminders

Authenticated app capabilities:

- apps do not run provider OAuth themselves
- apps request `auth.request` and `capability.request` through the bridge
- the platform owns provider OAuth, token refresh, and privileged actions
- provider-backed actions require a valid platform session
- provider-backed app routes also require a short-lived signed app-session token
- each app manifest declares which providers and capabilities it is allowed to use
- app workspace failures are normalized into explicit states like `verifying`, `loading`, `auth-required`, `timeout`, `blocked`, and `error`

This keeps privileged access in the platform boundary instead of spreading it across plugins.

## Production delivery model

- development: external apps run from their own repos and app servers
- review: candidate builds can still be tested as separate deployments
- production: approved builds are copied into the platform and served as reviewed snapshots

The default `build:web` path now uses the committed reviewed snapshots already checked into the platform repo. If we intentionally want to refresh those snapshots from local sibling plugin repos, we use `build:web:rebuild` instead of the release-safe default.

This is the child-safety boundary that prevents the production host from loading mutable third-party app code directly.

## Scalability and Bottlenecks

ChatBridge is currently shaped for the final demo and a small pilot, not for `10,000` simultaneous chat generations. The important distinction is that time spent inside Chess, Vocab Builder, and Math Defender is mostly client-side. The hardest scaling case is not “10,000 students have an app open.” It is “10,000 requests hit the host chat and capability endpoints at the same time.”

Likely bottlenecks:

- host chat inference and outbound model-stream concurrency
- `/api/chatbridge/app-session-token` issuance during app launches
- provider-backed status and reminder routes for Google-backed apps
- large reviewed frontend bundles on cold loads, especially game assets

Lower-risk paths:

- reviewed app snapshots are static files and can be cached aggressively behind a CDN
- registration review storage is not on the hot student traffic path
- manifest verification at app launch is a lightweight fetch against reviewed static assets, not a heavy server-side review step

Next scaling steps:

- isolate host chat generation behind horizontally scalable stateless workers
- cache the approved catalog and other read-mostly platform metadata aggressively
- rate-limit and observe provider-backed capability routes separately from the main chat path
- keep provider/session state in shared durable storage instead of instance-local memory
- continue reducing the heaviest client bundles so app launch remains fast under load
