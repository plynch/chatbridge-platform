# Registration Review Verification

This guide exists so a grader, reviewer, or developer can verify the third-party registration workflow quickly without needing to discover a hidden admin route by accident.

## What the workflow is supposed to prove

ChatBridge does **not** trust arbitrary third-party apps just because they submit a manifest.

The review model is:

1. developer submits a manifest URL
2. platform validates and stores a registration record
3. reviewer approves or rejects it
4. publication binds the app to a reviewed platform-hosted snapshot
5. disable acts as a kill switch if the app should be removed later

## Why the full reviewer queue is hidden in production

ChatBridge is a student-facing product. The internal reviewer queue is not part of the normal student workflow, so production keeps it hidden unless explicitly enabled.

That is deliberate:

- students should not see reviewer controls
- reviewers still need a clear proof path
- the registration workflow must be provable independently of the student UI

## Fastest public proof path

Open:

- `/settings/reviews`

That page is a **proof surface**, not the full reviewer console. It shows:

- submit -> review -> publish / disable
- reviewer-only API surfaces
- workflow states
- what the workflow proves about trust and safety

This is the easiest path for a grader who wants to understand the model quickly.

## How to tell whether you have pending reviews

This is the part that is easy to miss:

- the public `/settings/reviews` proof page does **not** show the live pending queue
- to see actual pending reviews, you need either the internal reviewer UI enabled or the admin API

### Option A: internal reviewer UI in a controlled environment

Enable:

```bash
CHATBRIDGE_ENABLE_INTERNAL_PLUGIN_REVIEW=true
```

Then open:

- `/settings/reviews`

Paste the admin reviewer token, click `Load review queue`, and look for registrations with status:

- `pending`

### Option B: admin API

Use:

```bash
curl https://chatbridge-platform-web-production.up.railway.app/api/chatbridge/registrations \
  -H 'Authorization: Bearer <CHATBRIDGE_ADMIN_TOKEN>'
```

Then inspect the returned registrations and look for:

- `"status": "pending"`

If you have `jq`, this is the fastest idiot-proof filter:

```bash
curl -s https://chatbridge-platform-web-production.up.railway.app/api/chatbridge/registrations \
  -H 'Authorization: Bearer <CHATBRIDGE_ADMIN_TOKEN>' \
  | jq '.requests[] | select(.status == "pending") | {id, status, app: .manifest.name, version: .manifest.version, submittedAt: .createdAt}'
```

If that prints nothing, there are no pending reviews.

## Fastest API proof path

The workflow is fully testable through the platform API.

### Public intake

- `POST /api/chatbridge/registrations`

### Reviewer-only endpoints

- `GET /api/chatbridge/registrations`
- `GET /api/chatbridge/registrations/:id`
- `POST /api/chatbridge/registrations/:id/review`
- `POST /api/chatbridge/registrations/:id/publish`
- `POST /api/chatbridge/registrations/:id/disable`

Reviewer reads and mutations require:

- `Authorization: Bearer <CHATBRIDGE_ADMIN_TOKEN>`

### Example intake request

```bash
curl -X POST https://chatbridge-platform-web-production.up.railway.app/api/chatbridge/registrations \
  -H 'content-type: application/json' \
  -d '{
    "manifestUrl": "https://example.com/manifest.json",
    "requestedEnvironment": "staging",
    "submitterName": "Example Team",
    "submitterEmail": "dev@example.com",
    "notes": "Ready for review"
  }'
```

### Example reviewer read

```bash
curl https://chatbridge-platform-web-production.up.railway.app/api/chatbridge/registrations \
  -H 'Authorization: Bearer <CHATBRIDGE_ADMIN_TOKEN>'
```

### Example review decision

```bash
curl -X POST https://chatbridge-platform-web-production.up.railway.app/api/chatbridge/registrations/<id>/review \
  -H 'Authorization: Bearer <CHATBRIDGE_ADMIN_TOKEN>' \
  -H 'content-type: application/json' \
  -d '{
    "decision": "approve",
    "reviewerName": "ChatBridge Reviewer",
    "notes": "Manifest contract looks valid."
  }'
```

### Example publication

```bash
curl -X POST https://chatbridge-platform-web-production.up.railway.app/api/chatbridge/registrations/<id>/publish \
  -H 'Authorization: Bearer <CHATBRIDGE_ADMIN_TOKEN>' \
  -H 'content-type: application/json' \
  -d '{
    "reviewerName": "ChatBridge Reviewer",
    "notes": "Publishing reviewed snapshot.",
    "environment": "production",
    "snapshotEntryPath": "/reviewed-apps/example-app/index.html"
  }'
```

### Example disable / kill switch

```bash
curl -X POST https://chatbridge-platform-web-production.up.railway.app/api/chatbridge/registrations/<id>/disable \
  -H 'Authorization: Bearer <CHATBRIDGE_ADMIN_TOKEN>' \
  -H 'content-type: application/json' \
  -d '{
    "reviewerName": "ChatBridge Reviewer",
    "notes": "Disabling reviewed app."
  }'
```

## Workflow states

- `pending`: manifest accepted at intake, waiting for a reviewer decision
- `approved`: passed review, not yet promoted into the runtime catalog
- `rejected`: failed review and never becomes student-discoverable
- `published`: bound to a reviewed snapshot under `/reviewed-apps/...` and live in the approved catalog
- `disabled`: previously published app removed from the live catalog with review history preserved

## What to verify

The workflow should demonstrate:

1. public self-serve intake exists
2. reviewer reads are admin-gated
3. review decisions are durable
4. publication binds an app to a reviewed platform-hosted snapshot
5. disable acts as a platform kill switch
6. privileged reviewer and capability actions create persisted audit records

## Relevant docs and source

- [Plugin API](../docs/chatbridge-plugin-api.md)
- [Third-party app submission guide](../docs/third-party-app-submission.md)
- [Plugin system design](./PLUGIN_SYSTEM_DESIGN.md)
- [Server review routes](../server/web-server.mjs)
- [Reviewer proof surface](../src/renderer/routes/settings/reviews.tsx)
