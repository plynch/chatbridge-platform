# Chess App Spec

## Purpose

Chess is the flagship high-complexity app. It proves that the platform can support a long-running, stateful, bidirectional interaction with a rich UI and meaningful chat follow-up.

## Repo And Classification

- Repo: `repos/chatbridge-plugin-chess`
- App type: external public app
- Auth: none

## Primary User Flows

1. Student says "let's play chess"
2. Platform routes to Chess and opens the app workspace
3. App starts a new game and renders the board
4. Student plays through the board UI
5. Student asks the chatbot for help during the game
6. Chatbot responds using the current board summary
7. Game ends
8. App signals completion
9. Chat continues naturally after the game

## UI Requirements

- Interactive chess board
- Legal move validation
- Play against the computer
- Difficulty choices
- Choice of white or black
- Current turn indicator
- Last move indicator
- Game status messaging
- New game / resign actions
- Clear invalid move feedback

## Tool Surface

### `chess_start_game`

Starts a new chess session.

Parameters:

- optional mode
- optional player color
- optional resume flag

Direct board interactions happen inside the app UI, not through repeated chatbot tool calls.

## App-Owned State

- `appSessionId`
- current FEN
- move history
- turn
- status
- result
- orientation
- computer difficulty

## Chat-Visible Summary

The app should send compact updates such as:

- current turn
- last move
- game status
- short summary for chat follow-up

The platform does not need the full move tree on every update.

## Completion Conditions

The app should send `app.complete` when:

- checkmate
- stalemate
- draw
- resignation
- user explicitly ends the session

## Error Cases

- invalid move
- desynchronized board state
- app load failure

Errors should be surfaced clearly to both the user and the platform.

## Acceptance Criteria

- board renders correctly in the app workspace
- legal moves work
- a student can play against the computer
- invalid moves are rejected clearly
- chat can answer "what should I do here?" mid-game
- game completion returns control to chat cleanly
