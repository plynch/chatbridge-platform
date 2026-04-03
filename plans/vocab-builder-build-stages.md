# Vocab Builder Build Stages

## Stage 0. Bootstrap

- scaffold Vite React TypeScript app
- add placeholder iframe page
- add bridge bootstrap code

## Stage 1. Contract Wiring

- receive `platform.init`
- send `app.ready`
- store `session_id`

## Stage 2. Study Flow

- topic selection
- vocab card flow
- progress tracking

## Stage 3. State Updates

- send compact `app.state.update` payloads
- expose progress and difficult-term summary

## Stage 4. Auth Capability

- request platform-mediated Google auth
- request reminder creation capability
- handle success / denial cleanly

## Stage 5. Completion

- send `app.complete` with progress summary

## Stage 6. Hardening

- refresh recovery
- empty-topic or bad-content handling
- auth error handling
