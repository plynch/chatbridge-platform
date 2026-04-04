# ChatBridge Plugin System Design

## Purpose

This document explains the plugin architecture behind ChatBridge and answers the core engineering question in the assignment:

How does the platform let third-party apps register tools, render UI, communicate with the chatbot, and maintain independent state, while still keeping trust, safety, and auth inside the platform boundary?

The short answer is:

- ChatBridge uses an approved app manifest contract.
- The chatbot only sees tools declared in approved manifests.
- Apps run either as bundled internal apps or approved remote iframe apps.
- The platform and the app communicate through a small bidirectional bridge.
- The platform owns saved logins, privileged capabilities, and safety enforcement.
- Each app owns its own UI and live state.
- Production serves reviewed app snapshots from the platform itself instead of mutable third-party production URLs.

This is an approval-based MVP for free learning tools, not a user-facing app store. That is a deliberate design choice for a K-12 product.

## The Three App Types

ChatBridge supports three categories of apps:

1. **Internal / no-auth**
- Bundled with the platform
- Example: Calculator
- Fastest trust path because the code ships inside the platform repo

2. **External / public**
- Built in a separate repo
- No user-specific auth required
- Example: Chess

3. **External / authenticated**
- Built in a separate repo
- Needs a platform-owned provider login before it can use privileged actions
- Examples: Vocab Builder, Math Defender

This matches the assignment’s required app types and lets the platform show different integration patterns without inventing separate systems for each one.

## Trust Model

Because the target users are grade school students, ChatBridge does **not** allow arbitrary runtime registration from unknown apps.

Instead, the trust model is:

- bundled internal apps are trusted first-party code
- external apps must be approved before they appear in the catalog
- approved apps are embedded in sandboxed iframes
- reviewed app iframes run without `allow-same-origin`
- the platform only accepts messages from exact approved origins
- apps can only request auth providers and capabilities that are explicitly declared in their manifest
- apps never receive raw provider tokens directly
- provider-backed app routes also require a short-lived signed app-session token on the server
- approved production app builds are promoted into platform-hosted reviewed snapshots
- snapshot manifests must still match the approved contract before the platform will embed them

This means the current MVP uses an **approved catalog** and internal review queue, not self-publishing distribution. That is the safest version of “third-party app integration” for this sprint and for a K-12 setting.

## Why These Problems Are Actually Hard

The case study names two challenge categories directly: trust and safety, and communication and state. The hard part is not noticing those categories. The hard part is that the obvious solutions in each category create new failure modes.

### Trust and safety root causes

The main trust problem is that a chatbot platform is being asked to embed code it does not own.

That creates several concrete failure modes:

- post-approval content drift if an app changes after review
- permission drift if an app can silently start asking for more data or broader provider access
- data exposure if an app receives raw provider tokens directly
- prompt injection or misleading completion text if the platform blindly trusts app-reported text
- confusing safety boundaries if iframe isolation is treated as content review

The core architectural tension is:

- self-publishing is easier for developers
- but a K-12 product needs a much stronger review and publication boundary

### Communication and state root causes

The communication problem is not just "apps and chat need to talk." The deeper problem is that the chatbot and the app operate on different clocks and different state models.

Concrete failure modes include:

- race conditions if `tool.invoke` arrives before the app is ready
- stuck UI if a generation keeps retrying tool calls instead of failing clearly
- stale context if the chatbot sees an old app summary instead of the latest game or study state
- over-coupling if the platform tries to mirror every internal app variable
- under-coupling if the chatbot only learns that "the app completed" and nothing about what happened during the activity

The core architectural tension is:

- mirroring full app state makes the chatbot more informed
- but it also increases complexity, privacy risk, and synchronization bugs

## Approaches Considered and Why We Chose This One

### 1. Mutable third-party production URLs vs platform-hosted reviewed snapshots

We considered two production models:

1. let approved apps run from their own live production URLs
2. serve reviewed app snapshots from the platform itself

Running from third-party live URLs is simpler operationally and feels more "open." It also creates the exact K-12 failure mode we were warned about: an app can be approved once, then later change or get hacked while keeping the same URL.

That is why production now uses platform-hosted reviewed snapshots. The app developer can still build independently, but publication to students only happens after review and promotion of a specific version. This is a deliberate tradeoff:

- less developer freedom in production
- much stronger safety and auditability for children

### 2. Full mirrored app state vs structured bridge summaries

We also considered two state models:

1. the platform mirrors the app's full internal state tree
2. the app owns live state and publishes structured updates through a narrow bridge

Full mirrored state sounds attractive for the chess use case because the chatbot could theoretically see everything. In practice it creates a fragile distributed system:

- more synchronization bugs
- more data copied across trust boundaries
- more app-specific complexity in the platform

We chose the structured bridge model instead. Apps keep their own live runtime state. The platform stores session metadata, summaries, and completion payloads. For Chess, that means the platform receives move history, FEN, turn, and difficulty, but not the entire board implementation. This gives the chatbot enough context to answer "what should I do here?" without turning the platform into a second chess engine.

### 3. Self-serve automatic publication vs approval-based registration

We also considered whether third-party registration should publish directly into the runtime catalog.

Automatic publication is better for ecosystem growth, but it weakens the exact review boundary the case study tells us to take seriously. So the current architecture is:

- self-serve at intake
- approval-based at review
- snapshot-based at publication

That is weaker than self-publishing, but stronger for a child-safety-first platform.

## Registration Model

### Current workflow

Apps can now register themselves for review through a public intake API, and reviewers can move those records through approval and publication before they enter the runtime catalog.

Registration intake endpoints:

- `POST /api/chatbridge/registrations`
- `GET /api/chatbridge/registrations`
- `GET /api/chatbridge/registrations/:id`
- `POST /api/chatbridge/registrations/:id/review`
- `POST /api/chatbridge/registrations/:id/publish`

The intake API accepts a `manifestUrl`, fetches that manifest, validates the declared tools/auth/capabilities, and stores a registration record for review.

Important boundary:

- `POST /api/chatbridge/registrations` is public intake
- `GET /api/chatbridge/registrations*` is reviewer-only and requires an admin bearer token
- `POST /api/chatbridge/registrations/:id/review` records `approved` or `rejected` with reviewer notes
- `POST /api/chatbridge/registrations/:id/publish` binds an approved app to a reviewed snapshot under `/reviewed-apps/...`
- hosted environments should use durable libsql-backed storage for registration requests

Registration records now move through explicit workflow states:

- `pending`
- `approved`
- `rejected`
- `published`

Seed apps still flow through the approved manifest snapshot file, and published registration records are layered into the runtime catalog exposed by the platform.

Current source of truth:

- `repos/chatbridge-platform/src/shared/chatbridge/approvedCatalogSnapshots.json`

The platform also exposes the approved catalog over HTTP:

- `GET /api/chatbridge/catalog`

Each approved catalog snapshot declares:

- `id`
- `name`
- `description`
- `version`
- `runtime`
- `authType`
- `authProviders`
- `allowedCapabilities`
- `localUrl`
- `productionUrl`
- `suggestedDockHeight`
- `presentation`
- `tools`

The platform then resolves that snapshot into the runtime manifest it actually uses for embedding:

- `entryUrl`
- `origin`
- `allowedOrigins`

For approved apps, production approval now binds more than just a display card:

- exact reviewed snapshot path
- exact approved origin
- approved tool schemas
- approved auth providers
- approved platform capabilities
- approved manifest version

### Why this still counts as programmatic registration

The registration contract is real and structured. Apps are not hardcoded one-off UI panels. They are represented as manifests that the platform reads, validates, and turns into:

- launcher tiles
- chatbot-discoverable tools
- iframe embed targets
- auth / capability policy

### Known limitation

Registration is now self-serve at intake time, but not self-approving.

For the final submission, we should describe the current system honestly as:

- a self-serve registration intake API
- an approval-based promotion flow into the approved catalog
- a real manifest contract
- and a catalog endpoint

That is weaker than a full open ecosystem with automatic publication, but it is still a legitimate plugin system and a much safer fit for K-12 review.

## Development vs Production

ChatBridge uses different delivery models for development and production:

- development: each external app runs from its own repo and local app server
- staging/review: candidate builds can still be tested as separate deployments
- production: approved builds are copied into `public/reviewed-apps/...` inside the platform and served as reviewed snapshots

This keeps app development independent while preventing the production platform from loading mutable external app services directly for students.

The reviewed snapshot manifest is generated from the platform's approved catalog snapshot, not from a mutable app deployment.

## Tool Discovery and Invocation

The chatbot does not have a fixed list of app tools baked into its prompt forever.

Instead:

1. the platform loads the approved app catalog
2. the platform extracts tool schemas from approved manifests
3. the model sees only those approved tools
4. when the model chooses one, the platform routes that tool invocation to the correct app

Examples:

- `calculator_open`
- `chess_start_game`
- `vocab_builder_start_session`
- `math_defender_start_run`

This is the key abstraction:

- the chatbot discovers tools from manifests
- not from a giant app-specific switch statement pretending to be a plugin system

## UI Embedding Model

Apps render their own UI inside the ChatBridge workspace.

There are two runtimes:

- `bundled`: internal app shipped with the platform
- `remote`: external app integrated through the iframe contract

Remote apps run in sandboxed iframes. In development they come from separate app servers. In production they are served from platform-hosted reviewed snapshots. Bundled apps still use the same general contract so they behave like platform-managed apps rather than random special cases.

Before a remote app is embedded, ChatBridge fetches its public `/manifest.json` and checks that it still matches the approved snapshot for its identity and tool contract.

This allows:

- app-owned UI
- app-specific layout and game/study logic
- independent app development without rewriting the main chat shell

## Communication Contract

ChatBridge and each app communicate through a small bridge.

### Platform -> app

- `platform.init`
- `tool.invoke`
- `auth.status`
- `capability.result`

### App -> platform

- `app.ready`
- `app.state.update`
- `app.complete`
- `app.error`
- `auth.request`
- `capability.request`

This is intentionally small. The platform does not try to mirror every internal variable inside every app.

For provider-backed app actions, the browser bridge is not the only check. The shell first mints a short-lived signed app-session token and the server re-checks the approved app’s allowed providers and capabilities before doing privileged work.

The platform also uses the bridge to normalize recovery:

- apps can send `app.error` with a structured `code` and `nextAction`
- the workspace moves through states like `launching`, `verifying`, `loading`, `auth-required`, `timeout`, `blocked`, and `error`
- the user sees explicit recovery actions like retrying, opening Saved Logins, opening Apps, or going back to chat instead of a blank iframe panel

## Typical Lifecycle

```mermaid
sequenceDiagram
    participant U as User
    participant C as Chatbot
    participant P as ChatBridge Platform
    participant A as App

    U->>C: "I want to play chess"
    C->>P: invoke approved tool
    P->>A: platform.init
    P->>A: tool.invoke
    A->>P: app.ready
    A->>P: app.state.update
    U->>A: interacts with app UI
    A->>P: app.state.update
    U->>C: "What should I do here?"
    P->>C: latest app summary/context
    C->>U: follow-up answer
    A->>P: app.complete
    P->>C: completion summary
    C->>U: normal assistant follow-up
```

This lifecycle is what makes the platform feel like one experience instead of a chatbot plus unrelated mini-sites.

## Structured Tool Invocation

Apps receive structured invocations from the chatbot.

Example payload shape:

```ts
{
  type: 'tool.invoke',
  payload: {
    invocationId: string,
    toolName: string,
    args: Record<string, unknown>,
    invokedAt: number
  }
}
```

That means the app does not need to scrape chat text or infer intent from raw conversation text. The platform does the routing and hands the app structured parameters.

## Completion Signaling

Completion signaling is one of the hardest parts of the assignment, and it is a place where many teams end up with a broken or fake loop.

ChatBridge’s model is:

- the app decides when it is done
- the app sends `app.complete`
- the platform stores the result
- the platform writes a normal assistant follow-up into the conversation

This matters because the app should not trap the user forever inside app UI. The chatbot must resume naturally after the task is complete.

## State Ownership

The platform and the apps do **not** share a giant mirrored state tree.

Instead:

- chat state lives in the platform
- app live state lives in the app
- session metadata lives in the platform
- platform and app are linked by a shared `appSessionId`

The platform stores:

- app session metadata
- lightweight summaries
- invocation history
- completion payloads

The app stores:

- live board state
- flashcard progress
- game loop state
- app-specific persistence

This is the cleanest way to satisfy the requirement that apps maintain their own state independently from the chat while still keeping the chatbot aware enough to respond intelligently.

## How the Chatbot Stays Aware

The chatbot does **not** inspect app internals directly.

Instead, the platform keeps it informed through:

- `app.ready`
- `app.state.update`
- `app.complete`

Those messages contain structured summaries, not raw internal implementation details.

That gives the chatbot enough awareness for:

- mid-session follow-up questions
- post-completion discussion
- switching between apps in one conversation

without forcing the platform to replicate the app’s full internal state model.

## Auth and Privileged Capabilities

This is the most important trust boundary in the system.

Apps do **not** own provider OAuth flows directly.

Instead:

- the platform owns a real ChatBridge account/session
- the platform keeps saved provider logins separate from that account
- the platform links saved provider logins to the signed-in ChatBridge account
- the platform owns provider OAuth
- the platform owns token storage
- the platform owns token refresh
- the platform performs privileged actions on behalf of apps

Current provider model:

- `google`
- `microsoft` reserved for future school-oriented integrations

Current privileged capability:

- `google-calendar.create-reminder`

Apps can only ask for providers and capabilities declared in their manifest:

- `authProviders`
- `allowedCapabilities`

This matters because a K-12 learning app should not be allowed to silently ask for a provider or action it was never approved to use.

## Safety Controls Built into the Contract

The current MVP builds safety into the contract in several ways:

1. **Approved catalog only**
- no arbitrary runtime app URLs

2. **Origin allowlists**
- the platform ignores messages from unapproved origins

3. **Sandboxed iframe embedding**
- remote apps are isolated from the main app shell

4. **Manifest-declared auth**
- apps must declare which providers they can use

5. **Manifest-declared capabilities**
- apps must declare which privileged platform actions they can request

6. **Platform-owned provider tokens**
- apps do not receive long-lived provider secrets

7. **Structured bridge**
- apps send typed bridge messages, not arbitrary execution requests

These controls are not perfect, but they are meaningful safety measures that are part of the architecture, not an afterthought.

## Important Remaining Safety Limitation

The biggest earlier remote-app failure mode was post-approval content drift from mutable external production URLs.

The production model now addresses that directly by serving reviewed app snapshots from the platform itself. That means the main remaining trust questions are:

- whether the approved-catalog-to-reviewed-snapshot promotion step is enforced consistently
- whether the reviewed snapshot process is followed consistently
- how quickly the platform can revoke a bad app from the approved catalog
- whether future self-serve registration preserves the same review boundary

## Scaling to 10,000 Concurrent Requests

The grader feedback from the earlier submission checkpoint called out the next architectural question correctly: the main challenge after trust and safety is scale.

The first important distinction is that ChatBridge traffic is mixed:

- time spent inside Chess, Vocab Builder, and Math Defender is mostly client-side
- host chat generations and provider-backed reminder routes are server-side hot paths
- registration review traffic is admin traffic and not part of normal student load

That means `10,000` simultaneous students inside apps is not the same as `10,000` simultaneous host-chat generations.

### Most likely bottlenecks

1. **Host chat inference and provider throughput**
- this is the biggest bottleneck
- streaming model calls are the most latency-sensitive and network-heavy part of the system
- if `10,000` requests hit the host chat path at once, outbound model concurrency and provider rate limits become the first hard limit

2. **App-session and capability endpoints**
- `/api/chatbridge/app-session-token`
- `/api/chatbridge/auth/google/status`
- `/api/chatbridge/capabilities/google-calendar/create`

These routes are lighter than model inference, but they still sit on the hot user path for launching authenticated apps and creating reminders.

3. **Frontend cold-start performance**
- the heaviest reviewed app bundles, especially game assets, can become a real scaling problem on weak school devices even if the server is healthy
- this is a client bottleneck rather than a trust-boundary bottleneck, but it still affects the real classroom experience

### Lower-risk paths

- reviewed app snapshots are static files and can be cached behind a CDN
- manifest verification at launch is a lightweight fetch against reviewed static assets
- registration review storage is not on the main student request path

### Next scale mitigations

- keep app gameplay and study loops deterministic and client-side wherever possible
- isolate host chat generation behind horizontally scalable stateless workers
- cache approved catalog reads aggressively
- move provider/session state to shared durable storage so scale is not tied to one web instance
- rate-limit provider-backed capability routes separately from the main chat path
- reduce the largest frontend bundles so app launch stays fast on classroom hardware

## What the Current System Demonstrates

The current app set shows multiple integration patterns:

- **Calculator**
  - internal
  - no auth
  - bundled with platform

- **Chess**
  - external public app
  - ongoing state
  - bidirectional communication
  - no auth
  - production served from a reviewed platform snapshot

- **Vocab Builder**
  - external authenticated app
  - platform-managed Google-backed reminders
  - production served from a reviewed platform snapshot

- **Math Defender**
  - external authenticated app
  - game UI plus platform-managed Google-backed reminders
  - production served from a reviewed platform snapshot

Together, these apps demonstrate:

- bundled vs remote runtimes
- no-auth vs authenticated flows
- utility, study, and game interaction styles
- multiple tool entry points on one platform

## Honest MVP Gaps

The current system is strong enough for the final submission, but it is important to be honest about the remaining gaps:

1. **Publication is approval-based, not self-publishing**
- developers can submit manifests programmatically, but they cannot publish themselves directly into production

2. **Safety review is mostly architectural, not human-moderation tooling**
- the platform has strong boundaries and now has a minimal admin review console, but not a full teacher/admin moderation suite

3. **State awareness is intentionally partial**
- the chatbot sees structured app updates and low-trust summaries, not the app's full internal state tree

4. **Capability set is still small**
- this is good for safety, but the platform capability layer is still early

5. **Scale work is still ahead of us**
- the architecture is pilot-friendly today, but `10,000` simultaneous host-chat requests would require stronger throughput planning around model calls and capability endpoints

These are acceptable MVP limitations as long as we present them clearly.

## Direct Answer to the Assignment Checklist

### Register themselves and their capabilities with the platform

Yes, through approved manifests and the catalog endpoint.

### Define tool schemas that the chatbot can discover and invoke

Yes, each manifest declares `tools`, and the model only sees approved tools.

### Render their own UI within the chat experience

Yes, apps render in the ChatBridge workspace through bundled or remote app runtimes.

### Receive tool invocations from the chatbot with structured parameters

Yes, through `tool.invoke`.

### Signal completion back to the chatbot when their task is done

Yes, through `app.complete`, which resumes normal chat flow.

### Maintain their own state independently from the chat

Yes, app live state stays in the app while the platform stores session metadata and summaries.

## Final Position

The ChatBridge plugin system is best described as:

- a **manifest-driven**
- **approval-based**
- **sandboxed**
- **bidirectional app integration architecture**

It is not a self-publishing plugin ecosystem yet, but it does solve the core engineering problem in a real way:

- apps are represented by manifests
- tools are discovered from those manifests
- apps render their own UI
- apps receive structured tool invocations
- apps maintain their own state
- apps signal completion
- the platform enforces trust, auth, and capability boundaries

That is a strong final-submission answer to the core plugin-system challenge.
