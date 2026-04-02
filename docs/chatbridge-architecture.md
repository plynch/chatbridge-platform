# ChatBridge Architecture

## Platform responsibilities

The platform owns:

- chat history
- tool routing
- approved app catalog
- iframe embedding
- app session lifecycle
- completion signaling
- shell Google sign-in
- Google Calendar OAuth and reminder capability

## App responsibilities

Each app owns:

- its own UI
- its own internal state
- its own repo and deployment
- app-specific gameplay or study logic

Current apps:

- Chess
- Vocab Builder
- Math Defender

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

Shell identity:

- the user signs in to ChatBridge with Google through Firebase Auth
- the platform verifies the Firebase ID token server-side
- the platform stores a signed shell session cookie

Authenticated app capabilities:

- apps do not run Google OAuth themselves
- apps request `auth.request` and `capability.request` through the bridge
- the platform owns Google Calendar OAuth, token refresh, and event creation

This keeps privileged access in the platform boundary instead of spreading it across plugins.
