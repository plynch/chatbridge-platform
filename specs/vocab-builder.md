# Vocab Builder App Spec

## Product Definition

Vocab Builder is a short, focused study app. A student opens it to work through a small word list, mark which terms they know, flag which ones need more work, and create a Google Calendar reminder through the platform when they want to study again.

It is the authenticated proof point for the project. The study loop matters, but the app is not complete unless the platform-mediated Google reminder flow works end to end.

Initial content comes from TEKS science vocabulary, but the product is a general-purpose vocab study app.

## Repo And Classification

- Repo: `repos/chatbridge-plugin-vocab-builder`
- App type: external authenticated app
- Auth: platform sign-in plus platform-mediated Google Calendar reminder capability

## User Promise

- I can start a quick vocab study session from chat.
- I can move through terms one at a time without getting lost.
- I can mark terms I know and the ones I still need to review.
- I can ask the chatbot for help on the current term.
- When I finish, the app gives chat a clean summary of what happened.

## MVP For Tomorrow

The app should ship as a polished flashcard workflow, not a quiz engine.

Must have:

- one science topic with 8-12 terms
- one active term card at a time
- actions: `Know it`, `Review again`, `Ask chat`
- visible progress
- difficult-terms list
- end-of-session summary
- app-owned state persistence by `appSessionId`
- platform-mediated Google Calendar reminder creation

Nice to have:

- multiple starter topics

Do not build:

- spaced repetition scheduling
- teacher dashboards
- content authoring
- curriculum management
- rich media cards

## Core User Flow

1. Student asks to study vocabulary.
2. Platform invokes `vocab_builder_start_session`.
3. App opens a session for the chosen topic.
4. Student works through terms one by one.
5. Student can mark `Know it`, `Review again`, or `Ask chat`.
6. App keeps track of progress and difficult terms.
7. Student finishes the set or exits early.
8. App sends a summary back to chat.

## UI Shape

- large current-term card
- compact topic picker or topic label
- three primary actions under the card
- progress bar and remaining-count summary
- side rail or footer for difficult terms and session stats
- reminder CTA near the end of the flow

## Tool Surface

### `vocab_builder_start_session`

Opens or resumes a vocab session.

Parameters:

- `topic`
- `termLimit`
- `resume`

### `vocab_builder_end_session`

Ends the current study session.

Parameters:

- `reason`

The `Ask chat` action is a normal chat action anchored to the current term. It does not need its own app tool in v1.

## App-Owned State

- `sessionId`
- `topic`
- `termIds`
- `currentIndex`
- `masteredIds`
- `reviewAgainIds`
- `askedChatIds`
- `status`
- `reminderStatus`
- `googleConnectionStatus`

## Chat-Visible Summary

The platform should only see compact study context:

- topic
- current progress
- mastered count
- review-again count
- current term
- reminder status

## Authentication Model

- The app does not run Google OAuth itself.
- The app asks the platform for reminder capability.
- The platform owns token storage and token refresh.
- The app only needs to know whether reminder creation succeeded or failed.

## Completion Conditions

Send `app.complete` when:

- the student finishes the set
- the student exits the session
- reminder creation finishes and the study task is complete

## Error Cases

- empty topic data
- bad session state
- auth denied
- reminder creation failure
- iframe or app load failure

## Staged Build Plan

### Stage 1: Real Study Loop

- hardcode one starter topic
- implement one-card-at-a-time flow
- persist session by `appSessionId`
- send `app.ready`, `app.state.update`, and `app.complete`

### Stage 2: Chat Awareness

- make `Ask chat` anchor to the current term
- send better state summaries back to the platform
- verify follow-up chat can discuss current term and progress

### Stage 3: Authenticated Capability

- add `Create reminder`
- route reminder requests through the platform
- keep auth failure graceful and non-blocking
- do not consider the app done until this works on the deployed platform

## Acceptance Criteria

- the student can finish a full study session in the app workspace
- progress survives refresh and resume
- the chatbot can discuss the current session accurately
- the user can connect Google through the platform
- the app can create a Google Calendar reminder through the platform
- the app hands a clean completion summary back to chat
