# IMPLEMENTATION_PLAN

## Purpose

Capture the implementation sequence that got ChatBridge from a forked platform shell to the final submission, while preserving the scope decisions that mattered under time pressure.

## Final Submission Note

This file is included as a build artifact. The milestones below describe the execution order we used while shipping ChatBridge, not the remaining backlog.

## Ralph-Inspired Approach

We are not setting up a fully autonomous loop first. We are using the parts of Ralph that help most under time pressure:

- tight specs in `specs/*`
- one prioritized implementation plan
- one task at a time
- backpressure after each task
- plan updates after each task
- fast plan rewrites if reality changes

## Repo Topology

This repo is the planning and orchestration workspace.

Target local layout:

- `repos/chatbridge-platform`
- `repos/chatbridge-plugin-chess`
- `repos/chatbridge-plugin-vocab-builder`
- `repos/chatbridge-plugin-math-defender`

## Milestones

### 0. Bootstrap Repos

- Create `repos/`
- Import the Chatbox fork into `repos/chatbridge-platform`
- Create the three plugin repos as separate apps
- Decide local ports and environment conventions

Definition of done:

- all four repos exist locally
- platform runs
- each plugin repo has a placeholder app shell

### 1. Lock The Platform Contract

- Implement the manifest model
- Implement approved app registry loading
- Implement the bridge event types
- Implement the app session model
- Implement the app workspace shell in the platform

Definition of done:

- the platform can register an approved app
- the app workspace opens and hosts an iframe
- the app receives `platform.init`
- the platform can receive `app.ready`, `app.state.update`, `app.complete`, and `app.error`

### 2. Ship Chess As The First Full Vertical Slice

- Build the Chess plugin against the real contract
- Support new game, move validation, board state updates, and game completion
- Support chatbot follow-up on current position

Definition of done:

- user can start chess from chat
- board renders in the app workspace
- user can play a legal game
- invalid moves produce clear errors
- chat can discuss the current board state
- completion returns cleanly to chat

### 3. Add Routing, Context, And Failure Recovery

- Inject dynamic tool schemas at runtime
- Handle ambiguous routing cleanly
- Refuse unrelated app invocations
- Preserve app session state across refresh
- Pause sessions on chat close
- Add platform-level error handling for iframe/app failures

Definition of done:

- multi-turn chat works around active app sessions
- session resumes after refresh
- failed apps degrade to a clear chat message

### 4. Ship Vocab Builder With Authenticated Capability

- Treat Vocab Builder as its own small product, not just plugin two
- Build the standalone study loop first
- Add app-owned progress state
- Add platform-mediated Google-backed capability access as part of the core implementation
- Add reminder creation through a platform capability

Definition of done:

- user can start a vocab session from chat
- progress is tracked inside the app
- user can refresh Google access through the platform
- app can request reminder creation through the platform
- chat can discuss progress and results

### 5. Ship Math Defender

- Treat Math Defender as its own small game, not just plugin three
- Build the core run loop first
- Use a minimal but polished game loop
- Return score, streak, and run summary to the platform

Definition of done:

- user can start the game from chat
- game runs in the app workspace
- the gameplay loop feels like a real mini-game
- completion summary comes back into chat

### 6. Final Integration And Deployment

- Confirm all three apps can be used in rapid succession
- Smoke test the full lifecycle for each app
- Deploy platform and app repos
- Document local setup and third-party developer workflow

Definition of done:

- 3 working apps are deployed
- chat retains context across app switches
- contribution workflow is documented

## Build Order Inside A Single Day Push

If we try to finish in one long day, this is the order:

1. Bootstrap repos
2. Platform shell + app workspace
3. Manifest registry + bridge
4. Chess end to end
5. Session persistence + completion into chat
6. Vocab Builder auth path
7. Math Defender
8. Deployment + smoke tests

## Scope Cuts If Time Hurts

Cut these before weakening the contract:

- fancy admin UI for app approval
- multi-provider model support beyond the default path
- advanced teacher reporting UI
- overly rich game mechanics in Math Defender
- anything that bypasses the shared plugin contract

Do not cut:

- manifest-driven registration
- iframe rendering in the app workspace
- completion signaling
- context retention
- one authenticated app path
- three separate app repos using the same contract
