# Registration Review Verification

This checklist exists so a reviewer can verify the third-party registration workflow quickly without needing to discover a hidden admin route by accident.

## Why the reviewer UI is hidden by default

ChatBridge is a student-facing product. The internal reviewer queue is not part of the normal student workflow, so production keeps it hidden unless explicitly enabled.

That is deliberate:

- students should not see admin review controls
- reviewers still need a clear proof path
- the registration workflow must be provable independently of the student UI

## Fastest proof path: admin API

The workflow is fully testable through the platform API.

Public intake:

- `POST /api/chatbridge/registrations`

Reviewer-only endpoints:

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

## Optional proof path: internal reviewer UI

If you want to see the same workflow through a UI in a controlled demo environment, enable:

```bash
CHATBRIDGE_ENABLE_INTERNAL_PLUGIN_REVIEW=true
```

Then open:

- `/settings/reviews`

That surface lets a reviewer:

- load submitted registrations
- approve or reject them with notes
- publish an approved registration to a reviewed platform-hosted snapshot
- disable a previously published app

## What to verify

The workflow should demonstrate:

1. public self-serve intake exists
2. reviewer reads are admin-gated
3. review decisions are durable
4. publication binds an app to a reviewed platform-hosted snapshot
5. disable acts as a platform kill switch
6. privileged reviewer and capability actions create persisted audit records

## Relevant source files

- `docs/chatbridge-plugin-api.md`
- `submission/PLUGIN_SYSTEM_DESIGN.md`
- `server/web-server.mjs`
- `src/renderer/routes/settings/reviews.tsx`
