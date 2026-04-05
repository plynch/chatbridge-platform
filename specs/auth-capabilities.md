# Auth Capability Spec

## Purpose

Authenticated apps need external access without becoming trusted credential holders. The platform should mediate authenticated capabilities while the app stays independently stateful.

## Early Build Decision

The early build supports one saved provider and one privileged capability:

- provider: `google`
- capability: `google-calendar.create-reminder`

## Security Boundary

- The platform owns OAuth flow
- The platform stores and refreshes provider tokens inside the platform boundary
- The platform binds provider-backed actions to an internal signed platform session
- The platform also requires a short-lived signed app-session token for app-originated privileged routes
- The app does not receive long-lived third-party credentials
- The iframe does not manage OAuth directly
- Apps may only request approved providers and approved capabilities from their manifest

## User Flow

1. User opens `Saved Logins` and connects Google once
2. User starts an authenticated app like Vocab Builder or Math Defender
3. User asks to create a study reminder
4. App sends `auth.request` or `capability.request`
5. Platform mints a short-lived app-session token tied to the approved app session
6. Platform checks whether the current platform session has a valid Google connection
7. If not, platform starts Google auth
8. Platform stores or refreshes tokens
9. Platform executes the Calendar capability
10. Platform returns success or failure to the app
11. App updates UI and eventually signals completion

## Early Capability API

The early capability surface should stay very small.

Current capability:

- `google-calendar.create-reminder`

Input should include:

- title
- target date/time
- optional description

Output should include:

- success/failure
- provider event id if created
- user-facing message

## Provider Model

The user-facing model now has two layers:

- **ChatBridge account** = who is signed into the platform
- **Saved Logins** = which provider-backed capabilities approved apps may use

Google is currently the first sign-in provider for the ChatBridge account, and that same Google relationship can also satisfy approved Calendar capability requests. That does **not** mean Google is the permanent identity model for ChatBridge.

Current provider cards:

- Google
- Microsoft (planned placeholder for future school integrations)

The platform can grow its provider list without changing the plugin bridge shape or collapsing provider-backed capability state into the platform identity model.

## Session Behavior

- While provider auth is unresolved, session state becomes `auth-required`
- While a privileged action is actively running, session may become `capability-pending`
- On success, session returns to `active`
- On denial, timeout, or provider failure, session becomes `error`, `timeout`, or `blocked` depending on the failure mode

## Platform Responsibilities

- surface provider login state clearly
- store and refresh provider tokens
- audit capability usage
- enforce per-app provider and capability allowlists
- enforce the same allowlists on server endpoints, not only in the browser bridge
- handle denial and failure clearly

## App Responsibilities

- request the provider or capability through the platform
- present the outcome clearly
- keep app-owned state independent from auth state

## Why This Model

This is the right trade-off because it gives us:

- strongest security boundary
- cleanest audit trail
- easiest token revocation
- least blast radius if one app is compromised
- compatibility with app-owned state
