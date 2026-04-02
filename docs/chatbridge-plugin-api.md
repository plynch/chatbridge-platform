# ChatBridge Plugin API

## Approved catalog

The platform loads approved app snapshots from:

- `src/shared/chatbridge/approvedCatalogSnapshots.json`

The platform also exposes the approved catalog at:

- `GET /api/chatbridge/catalog`

Each approved app declares:

- `id`
- `name`
- `description`
- `version`
- `authType`
- `localUrl`
- `productionUrl`
- `suggestedDockHeight`
- `tools`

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

### `capability.request`

Apps use this to ask the platform to perform privileged actions.

Current capability:

- `google-calendar.create-reminder`

## HTTP endpoints owned by the platform

### `POST /api/auth/session`

Accepts a Firebase ID token and creates a signed ChatBridge shell session.

### `DELETE /api/auth/session`

Clears the shell session and platform-owned Google cookies.

### `GET /api/auth/session/status`

Returns current shell sign-in state.

### `GET /api/chatbridge/catalog`

Returns the currently approved app manifests that the platform can expose for tool discovery and embedding.

### `GET /api/google/start`

Starts Google Calendar OAuth for the signed-in ChatBridge user.

### `GET /api/google/callback`

Completes Google Calendar OAuth and stores the refresh token in the platform boundary.

### `GET /api/google/status`

Returns whether the current signed-in ChatBridge user has a Google Calendar connection.

### `POST /api/google/calendar/create`

Creates a Google Calendar event for the current signed-in ChatBridge user.

## Error handling

Platform expectations:

- reject unknown auth providers
- reject unsupported capabilities
- reject unauthenticated capability requests
- reject app origins outside the approved Railway or localhost list
- time out and surface iframe load failures

App expectations:

- send compact state updates
- send explicit completion
- never assume provider auth is available without asking the platform
