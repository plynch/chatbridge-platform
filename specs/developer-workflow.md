# Developer Workflow Spec

## Purpose

The platform should feel like a real third-party developer product, not a special-case host for three internal demos.

## Repo Model

- Each app lives in its own repo
- The platform lives in its own repo
- This top-level workspace is for planning and orchestration only

## Expected Plugin Stack

For speed and consistency, the first-party plugins should use:

- React
- TypeScript
- Vite
- pnpm

This stack is fast to scaffold, easy to run locally, and good enough for the early build.

## Local Development Model

Suggested local ports:

- platform web dev server: `1212`
- chess plugin: `3201`
- vocab builder plugin: `3202`
- math defender plugin: `3203`

The platform should load local plugin iframe URLs during development through approved manifest snapshots.

## Developer Deliverables

A third-party developer should provide:

- hosted app URL
- public `manifest.json`
- tool schemas
- auth providers and capability requirements
- safety / educational statement
- data handling statement
- review instructions or test credentials
- optional presentation artwork for launcher surfaces

## Platform Developer Experience

The early platform should provide:

- a manifest example
- a bridge message reference
- a local test harness or example flow
- clear auth guidance
- useful logging when tool invocations or bridge events fail

## Review Model

- apps are reviewed before they become discoverable
- approvals are versioned
- the platform stores approved manifest snapshots
- reviewed production builds are copied into the platform as approved snapshots
- remote app manifests must match their approved contract before embedding
- authenticated actions are enforced by per-app provider and capability allowlists

## Early Build Constraint

The first three apps are first-party launch apps. They still need to use the same repo separation, manifest contract, review boundary, and catalog model that future third-party apps will use.
