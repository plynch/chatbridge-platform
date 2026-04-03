# ChatBridge Plugin API

## Approved catalog

The platform loads approved app snapshots from:

- `src/shared/chatbridge/approvedCatalogSnapshots.json`

The platform also exposes the approved catalog at:

- `GET /api/chatbridge/catalog`

Each approved catalog snapshot entry declares:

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
- `suggestedDockHeight`
- `presentation`
- `tools`

The platform resolves that snapshot entry into the runtime manifest it actually uses for embedding:

- `entryUrl`
- `origin`
- `allowedOrigins`

Current runtimes:

- `bundled` for first-party apps shipped with the platform
- `remote` for approved external apps integrated through the iframe contract

Current auth providers:

- `google`
- `microsoft` (reserved for future school-oriented integrations)

Development uses separate app servers through `localUrl`. Production uses platform-hosted reviewed snapshots through `productionUrl`.

Resolved reviewed app runtimes are embedded only from the exact approved origin in the snapshot, the platform checks the app's `/manifest.json` against the approved snapshot before showing the iframe, and the iframe runtime is sandboxed without `allow-same-origin`.

## Registration intake API

Third-party apps do not need a platform code edit just to submit themselves for review.

They can register through:

- `POST /api/chatbridge/registrations`

Payload:

```json
{
  "manifestUrl": "https://example.com/manifest.json",
  "requestedEnvironment": "staging",
  "submitterName": "Example Team",
  "submitterEmail": "dev@example.com",
  "notes": "Ready for review"
}
```

The platform will:

- fetch the manifest from `manifestUrl`
- validate the declared tool/auth/capability contract
- require a remote runtime
- require the app entry URL to stay on the same origin as the submitted manifest
- store a pending registration record for review

Admin review endpoints:

- `GET /api/chatbridge/registrations`
- `GET /api/chatbridge/registrations/:id`

Registration is self-serve at intake time, but approval is still required before an app enters the approved catalog or becomes discoverable to the model. Read endpoints are admin-only and are intended for reviewer use, not public cross-origin access.

## Tool contract

The model only sees tools declared in approved app manifests.

Example tool names:

- `chess_start_game`
- `vocab_builder_start_session`
- `math_defender_start_run`

## Platform to app messages

### `platform.init`

Sent when the iframe loads.

```ts
{
  type: 'platform.init',
  payload: {
    chatSessionId: string
    appId: string
    appSessionId: string
    manifestVersion: string
    tools: ChatbridgeToolSchema[]
    latestSummary?: string
  }
}
```

### `tool.invoke`

Sent when the chatbot chooses an app tool.

### `auth.status`

Used for platform-managed provider status like Google Calendar.

### `capability.result`

Returns the result of a privileged platform capability.

## App to platform messages

### `app.ready`

Sent after the app UI is ready.

### `app.state.update`

Used for lightweight structured summaries, not full app state mirroring.

### `app.complete`

Sent when the app finishes and wants the chat to resume.

### `app.error`

Sent when the app hits a fatal state the platform should surface.

### `auth.request`

Apps use this to ask the platform for provider status or provider connection.

The platform only honors providers listed in the app manifest’s `authProviders` field.

### `capability.request`

Apps use this to ask the platform to perform privileged actions.

Current capability:

- `google-calendar.create-reminder`

The platform only honors capabilities listed in the app manifest’s `allowedCapabilities` field.

The shell also mints a short-lived signed app-session token before it calls any privileged platform endpoint on behalf of an app. Server routes enforce the same per-app provider and capability allowlists that the browser bridge enforces.

## HTTP endpoints owned by the platform

### `POST /api/auth/session`

Internal endpoint that can create a signed platform session from a verified identity token.

### `DELETE /api/auth/session`

Clears the shell session and platform-owned Google cookies.

### `GET /api/auth/session/status`

Returns current platform-session state.

### `GET /api/chatbridge/catalog`

Returns the currently approved app manifests that the platform can expose for tool discovery and embedding.

### `POST /api/chatbridge/registrations`

Fetches a candidate app manifest, validates it, and stores a pending registration request. Hosted environments should back this with durable libsql storage.

### `GET /api/chatbridge/registrations`

Returns stored registration requests for an authenticated reviewer. Requires `Authorization: Bearer <CHATBRIDGE_ADMIN_TOKEN>`.

### `GET /api/chatbridge/registrations/:id`

Returns one stored registration request by id for an authenticated reviewer. Requires `Authorization: Bearer <CHATBRIDGE_ADMIN_TOKEN>`.

### `POST /api/chatbridge/app-session-token`

Returns a short-lived signed token for the active approved app session.

### `GET /api/chatbridge/auth/google/status`

Returns Google provider status for the requesting approved app session. Requires `X-ChatBridge-App-Session`.

### `POST /api/chatbridge/capabilities/google-calendar/create`

Creates a Google Calendar reminder for the requesting approved app session. Requires `X-ChatBridge-App-Session`.

### `GET /api/google/start`

Starts Google provider OAuth for the current platform session or for a new provider-backed platform session.

### `GET /api/google/callback`

Completes Google OAuth, stores the refresh token in the platform boundary, and binds it to the platform session.

### `GET /api/google/status`

Returns whether the current platform shell has a Google provider connection.

### `POST /api/google/calendar/create`

Legacy alias for the reminder capability route. Production app flows should use the app-scoped capability endpoint.

## Error handling

Platform expectations:

- reject unknown auth providers
- reject auth providers not approved for the requesting app
- reject unsupported capabilities
- reject capabilities not approved for the requesting app
- reject unauthenticated provider-backed capability requests
- reject provider-backed app requests without a valid signed app-session token
- reject app origins outside the exact approved origin list
- verify reviewed app manifests against the approved snapshot before embedding
- time out and surface iframe load failures

App expectations:

- send compact state updates
- send explicit completion
- never assume provider auth is available without asking the platform
