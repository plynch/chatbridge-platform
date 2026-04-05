# ChatBridge Demo Script

Target length: 3-5 minutes

## Goal

Show that ChatBridge is not just a chatbot with three demos glued on. It is a platform with:

- a manifest-based plugin contract
- tool discovery and structured invocation
- app-owned UI and app-owned state
- completion signaling back into chat
- platform-owned auth and capabilities
- a K-12 safety model built around approved reviewed app snapshots

## What To Open Before Recording

- Use **Chrome** for the recording. It is the browser we most recently verified for the Google-backed reminder flow.
- Live ChatBridge in a fresh tab
- `Settings -> Account`
- `Settings -> Saved Logins`
- Google Calendar in another tab if you want to verify a reminder visually
- `Apps`

## Strongest 4-Minute Script

### 0:00 - 0:25 Opening

Say:

> ChatBridge is an AI learning platform that can launch approved apps inside the conversation. A student can chat, jump into a game or study tool, and then come back to the same conversation with the chatbot still aware of what happened inside the app.

Show:

- home screen
- top nav with `Apps` and `Settings`
- visible ChatBridge opener message

### 0:25 - 0:55 Plugin system overview

Go to `Apps`.

Say:

> Each app is integrated through the same manifest contract. The platform uses that contract to render launcher tiles, expose tools to the model, apply auth policy, and decide what capabilities an app is allowed to request.

Show:

- Calculator
- Chess
- Vocab Builder
- Math Defender

Call out:

- Calculator = internal no-auth app
- Chess = external public app
- Vocab Builder and Math Defender = external authenticated apps

### 0:55 - 1:20 Account and Saved Logins

Go to `Settings`.

Say:

> ChatBridge now has an explicit platform account, and Saved Logins stay separate from that. Google is the first sign-in provider for ChatBridge, and it can also be connected as a Saved Login for approved app capabilities. Apps never own raw provider tokens. They ask the platform for approved actions instead.

Keep this short and return to chat or apps.

### 1:20 - 1:45 Internal no-auth app

Open Calculator from `Apps`.

Say:

> The calculator is the required internal no-auth app. It ships with the platform, but still uses the same app session model and can close cleanly back into the conversation.

Do:

- calculate `12 x 12`
- close the calculator

### 1:45 - 2:30 External public app

Type:

> I want to play chess

Say:

> This is the required Chess app. The chatbot discovers the approved Chess tool, invokes it with structured parameters, and the board opens inside the platform workspace.

Do:

- choose side and difficulty
- make 1-2 moves
- ask: `What should I do here?`

Say:

> The Chess app owns the live board state, but it sends structured summaries, move history, and board state back to the platform so the chatbot can stay aware of the game mid-session.

### 2:30 - 3:10 External authenticated app

Type:

> study vocab

Say:

> Vocab Builder demonstrates the authenticated app pattern. It runs in its own app context, but when it needs a reminder it does not run its own OAuth flow. Instead, it asks the platform for an approved Google-backed reminder capability.

Do:

- review one or two terms
- create a reminder

Optional:

- flash the calendar tab to show the event exists

### 3:10 - 3:35 Different interaction style

Type:

> I want to practice math

Say:

> Math Defender uses the same contract but a different interaction style. It is a fast-paced game rather than a study flow, which shows that the platform supports very different app behaviors without changing the host architecture.

Show:

- open the game
- answer one or two questions

### 3:35 - 4:20 Architecture and security close

Say:

> Under the hood, ChatBridge uses an approval-based plugin architecture. Each app declares its identity, runtime, tool schemas, auth providers, and allowed platform capabilities in a manifest. The chatbot only sees tools from the approved catalog. Apps render inside sandboxed workspaces and communicate through a small bridge with events like `platform.init`, `tool.invoke`, `app.state.update`, and `app.complete`.

Then say:

> One important design change we made during the project was in security. At first, external apps were running from their own live service URLs. We realized that was not strong enough for a real K-12 launch, because an approved app could later change or get hacked while keeping the same origin. So we changed production to serve reviewed app snapshots from the platform itself, and we now treat every third-party app update as a new version that must be reviewed again before promotion.

Finish with:

> So the platform uses iframes for isolation, but safety does not depend on iframes alone. It depends on approved manifests, reviewed snapshots, exact origin checks, capability allowlists, durable registration review storage, and platform-owned auth.

Optional add:

> We use Turso for the registration and review database because we needed durable hosted storage quickly, with a simple libsql client that fits our Node server cleanly. That let us stop relying on local disk in production and keep plugin registration review state persistent across deploys.

## Backup Short Version

If time is tight, do:

1. Show `Apps`
2. Show `Saved Logins`
3. Launch Calculator
4. Launch Chess and ask for advice mid-game
5. Launch Vocab Builder and create a reminder
6. Close with the architecture/security explanation

## Key Architecture Choices To Say Out Loud

- We used an iframe-based workspace model because it cleanly separates host UI from app UI.
- We used a small postMessage bridge instead of app-specific hacks.
- We kept app live state inside the app, and only shared summaries and structured state with the platform.
- We made auth platform-owned rather than per-app so tokens never leak into plugin code.
- We changed production hosting from mutable remote app URLs to reviewed platform-hosted snapshots because K-12 safety requires controlling what code is actually served.
- We use Turso-backed libsql storage for plugin registration review so hosted submission data is durable and not lost on restart or redeploy.

## Honest Caveat If Asked

Say:

> This is an approval-based plugin system for free learning tools, not a self-publishing app ecosystem yet. That was a deliberate safety choice for an early K-12 platform MVP.

## If Asked To Prove Registration Review

Say:

> The reviewer workflow is intentionally hidden from the normal student-facing UI, but it is real and independently testable. We can prove it either through the admin API endpoints or by turning on the internal reviewer surface in a controlled demo environment.

Then point to:

- `submission/REGISTRATION_REVIEW_VERIFICATION.md`
- `docs/chatbridge-plugin-api.md`

## If Asked About Scale

Say:

> The plugins themselves are mostly client-side, so the first scaling bottleneck is not students having apps open. The first bottleneck is host chat inference and outbound model throughput. After that, the next hot routes are app-session token issuance and Google-backed capability endpoints. Reviewed app snapshots are static and CDN-friendly, so they are much easier to scale than the host chat path.

## Must-Hit Requirements

- basic chat works
- multiple apps are visible
- at least 3 third-party apps are shown
- one internal no-auth app is shown: Calculator
- one authenticated app flow is shown
- tool invocation is visible
- app UI embedding is visible
- completion / return-to-chat is visible
- architecture and security model are both explained
