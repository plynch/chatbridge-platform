# Math Defender App Spec

## Product Definition

Math Defender is a short arcade-style drill game. The student answers math prompts under pressure, protects a base, builds a streak, and gets a clear end-of-run result back in chat.

The goal is not to simulate a full tower-defense game. The goal is to make a math drill feel alive without turning it into a giant game-engine project.

## Repo And Classification

- Repo: `repos/chatbridge-plugin-math-defender`
- App type: external public app
- Auth: none

## User Promise

- I can start a fast math game from chat.
- I understand the rule immediately.
- Correct answers feel rewarding.
- Wrong answers cost me something clear.
- When the run ends, the app gives chat a clean summary of how I did.

## MVP For Tomorrow

The app should be a polished short-run loop, not a complex game.

Must have:

- one core rule: answer correctly to defend the base
- one or two math skills total
- one short run length, about 60-90 seconds or until health reaches zero
- score, streak, and health
- visible win or loss state
- app-owned run persistence by `appSessionId`

Nice to have:

- two difficulties
- light canvas animation or motion

Do not build:

- enemy pathfinding
- projectiles
- upgrades
- multi-level progression
- audio systems
- heavy animation systems

## Core User Flow

1. Student asks to play a math game.
2. Platform invokes `math_defender_start_run`.
3. App opens a run with selected skill and difficulty.
4. Prompt appears.
5. Student answers.
6. Correct answers raise score and streak. Wrong answers reduce health.
7. Run ends on win, loss, timeout, or manual exit.
8. App sends a result summary back to chat.

## UI Shape

- large central play area
- current prompt and answer input
- score, streak, and health strip
- start, restart, and end controls
- compact mistakes or run summary rail

Canvas is optional in v1. A canvas-like game surface is enough if it feels responsive and game-like.

## Tool Surface

### `math_defender_start_run`

Opens or resumes a run.

Parameters:

- `skill`
- `difficulty`
- `resume`

### `math_defender_end_run`

Ends the current run.

Parameters:

- `reason`

Core gameplay happens inside the app, not through repeated tool calls.

## App-Owned State

- `sessionId`
- `runId`
- `skill`
- `difficulty`
- `score`
- `streak`
- `health`
- `questionIndex`
- `mistakes`
- `status`

## Chat-Visible Summary

The platform should only see:

- skill
- difficulty
- score
- streak
- health
- run status
- short result summary

## Completion Conditions

Send `app.complete` when:

- the player wins
- the player loses
- the timer ends
- the player exits the run

## Error Cases

- corrupted run state
- invalid question data
- UI or render failure
- timer failure

## Staged Build Plan

### Stage 1: Playable Drill

- one skill
- one difficulty
- prompt, input, grading, score, health
- send `app.ready`, `app.state.update`, and `app.complete`

### Stage 2: Game Feel

- add stronger visual feedback
- add streak feedback
- improve the end-of-run summary

### Stage 3: Breadth

- add second skill or second difficulty if time allows
- tighten summaries so chat can coach based on mistakes

## Acceptance Criteria

- the game feels like a real mini-product, not a button demo
- the student can complete a full run in the app workspace
- run state survives refresh and resume
- chat can discuss results accurately after the run
- the app uses the same platform contract as Chess
