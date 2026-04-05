# ChatBridge Demo Script

Target length: 4-5 minutes

## The Three Things This Demo Must Prove

If this demo works, a grader should leave with confidence in exactly three areas:

1. **Communication and state**
   - the chatbot can launch an app, stay aware of what is happening inside it, and continue the conversation naturally
2. **Trust and safety**
   - third-party apps are approval-based, sandboxed, and re-verified before launch instead of being trusted blindly
3. **Context retention**
   - the chatbot remembers useful results from the app after the interaction ends

Everything else in the demo should support one of those three points.

## Recording Setup

Open before you record:

- the live deployed ChatBridge app
- one fresh signed-in browser session
- `Apps`
- `Settings -> Saved Logins`
- `Settings -> App Reviews`
- optional: Google Calendar in another tab if reminder creation is stable

Use **one conversation** for the whole demo so the continuity is obvious.

## Demo Thesis

Say:

> ChatBridge is an AI chat platform that can launch approved third-party apps inside the conversation. The hard problem was not building three separate apps. It was designing the boundary between chat and the app: how tools are registered, how the UI is embedded safely, how the app sends state back, how completion returns to chat, and how authenticated capabilities stay in the platform instead of the iframe.

## 0:00 - 0:20 Show The Live Product

Show:

- live deployed app
- home or most recent session
- quick glance at `Apps` and `Settings`

Say:

> I’m going to focus on the parts the assignment actually cares about: communication and state, trust and safety, and context retention.

## 0:20 - 1:35 Vocab Builder

In the conversation, type:

> I want to study vocab.

Say:

> Vocab Builder is the most TutorMeAI-shaped product in this project. It is not just a plugin demo. It is a guided learning flow where the chatbot launches the app, the app owns the study experience, and the platform stays aware through structured lifecycle and state messages.

Do:

- launch Vocab Builder from chat
- reveal one definition
- mark one term `Need more practice`
- mark one term `Know it`
- if Google is connected and stable, create a reminder
- finish or pause the unit cleanly

As you do it, say:

> The platform does not need to mirror every detail of the study UI. The app owns the study state, but it sends compact updates and completion signals back across a typed bridge.

Then ask in chat:

> What should I review again?

Say:

> This is the context-retention test. The app is no longer the whole focus of the screen, but the chatbot still remembers the unit and the terms I marked for review.

## 1:35 - 2:20 Math Defender

In the same conversation, type:

> I want to practice math.

Say:

> Math Defender uses the same host contract, but the interaction style is completely different. That matters because the platform should not be specialized for one type of educational app.

Do:

- launch Math Defender
- choose a skill
- answer one prompt correctly
- optionally answer one incorrectly

Say:

> Here the app owns a real-time game loop. The host only needs launch state, compact summaries, and completion signals. That separation keeps the platform generic instead of hard-coding game logic into chat.

## 2:20 - 3:10 Chess

In the same conversation, type:

> Let’s play chess.

Say:

> Chess is the required hard case because the chatbot has to stay aware of ongoing state mid-interaction, not just after the app finishes.

Do:

- start a new game
- make one or two legal moves
- ask:

> What should I do here?

If stable, briefly try an invalid move.

Say:

> This is the communication-and-state proof. The board lives in the app, but the app sends structured state back so the chatbot can answer about the current position instead of treating Chess like a dead embedded widget.

## 3:10 - 3:55 Trust And Safety

Go to `Settings -> App Reviews`.

Say:

> The assignment explicitly asked how to make third-party apps safe for children. Our most important design decision was to make publication approval-based. Developers can submit an app programmatically, but students only get reviewed snapshots served by the platform.

Show:

- the review workflow summary
- submit -> review -> publish / disable states

Then say:

> At launch, the platform re-verifies the live manifest against the approved snapshot, including normalized tool schemas, so a third-party URL cannot silently change behavior after approval. The app runs in a sandboxed iframe, and origin checks are enforced before communication is accepted.

## 3:55 - 4:20 Auth Boundary

Go to `Settings -> Saved Logins`.

Say:

> For authenticated apps, the platform owns the OAuth relationship and provider tokens. The third-party iframe never handles Google sign-in directly. It requests approved capabilities through the host, which keeps tokens out of plugin code.

If you created a reminder earlier, connect it back to Vocab Builder briefly.

## 4:20 - 4:45 Cost And Scale Close

Say:

> On costs, the host chat is the main AI expense. The embedded apps mostly run client-side, so they do not each create their own model bill. Under our current assumptions, the host path is about half a cent per student session, and we would budget closer to one cent to stay conservative. We also added Langfuse tracing for approved app and tool lifecycle events, which adds a small observability layer but stays much cheaper than model spend. At larger scale, the first bottleneck is still host chat inference and streaming, with app-session and provider-backed capability routes after that.

## 4:45 - 5:00 Close

Say:

> The strongest claim here is not that ChatBridge has three apps. It is that ChatBridge is a real platform. Third-party apps can register tools, render their own UI, communicate bidirectionally with the host, use platform-mediated auth safely, and return results back into the conversation without breaking the chat experience.

## Must-Hit Proof Points

- `Vocab Builder` proves post-app context retention
- `Math Defender` proves a different interaction style under the same contract
- `Chess` proves mid-session state awareness
- `App Reviews` proves trust and safety is contract-first, not bolted on later
- `Saved Logins` proves the auth boundary stays in the platform

## Phrasing To Prefer

Say concrete things like:

- `the platform compares the live manifest to the approved snapshot at launch`
- `apps send structured state updates and completion events back to the host`
- `Google auth stays in the platform, not in the iframe`
- `published apps are served as reviewed platform-hosted snapshots`

Avoid vague lines like:

- `we made it safe`
- `the chatbot stays aware`
- `apps integrate through a platform layer`
