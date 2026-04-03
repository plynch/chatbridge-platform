# Math Defender Build Stages

## Stage 0. Bootstrap

- scaffold Vite React TypeScript app
- add placeholder iframe page
- add bridge bootstrap code

## Stage 1. Contract Wiring

- receive `platform.init`
- send `app.ready`
- store `session_id`

## Stage 2. Gameplay Loop

- render canvas play area
- start a run
- support score, health, and streak

## Stage 3. State Updates

- send compact `app.state.update` payloads
- expose run summary for chat follow-up

## Stage 4. Completion

- send `app.complete` on win, loss, or exit

## Stage 5. Hardening

- refresh recovery
- canvas init failure handling
- bad run state handling
