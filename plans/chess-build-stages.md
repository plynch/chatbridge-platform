# Chess Build Stages

## Stage 0. Bootstrap

- scaffold Vite React TypeScript app
- add a placeholder iframe page
- add bridge bootstrap code

## Stage 1. Contract Wiring

- receive `platform.init`
- send `app.ready`
- store `session_id`

## Stage 2. Board UI

- render chess board
- support new game
- support legal move interaction

## Stage 3. State Updates

- send compact `app.state.update` payloads
- expose current board summary for chat follow-up

## Stage 4. Completion

- send `app.complete` on game end or manual exit
- return result summary for chat

## Stage 5. Hardening

- invalid move messaging
- state recovery on refresh
- load and desync error handling
