# AGENTS

This workspace uses a Ralph-inspired process, adapted for a fast two-day build.

## Workspace Model

- This repo is the planning and orchestration workspace.
- The actual code should live in separate repos under `repos/`.
- Initial repo targets:
  - `repos/chatbridge-platform`
  - `repos/chatbridge-plugin-chess`
  - `repos/chatbridge-plugin-vocab-builder`
  - `repos/chatbridge-plugin-math-defender`
- Do not use git submodules unless we are forced to. Separate repos inside one local workspace are simpler and faster.

## Ralph-Lite Rules

- Specs are the source of truth. Read `specs/*` before changing code.
- `IMPLEMENTATION_PLAN.md` is the active queue. Work from the top.
- One meaningful task per iteration.
- Update the plan after each completed task.
- Prefer short, deterministic tasks over broad refactors.
- If the plan stops matching reality, rewrite it instead of defending it.

## Guardrails

- Build the platform contract before polishing the apps.
- Do not hardcode platform behavior that only works for one app.
- App state stays in the app. Chat state stays in the platform.
- Closing chat pauses the app session by default. It does not delete app state.
- Authenticated capabilities go through the platform, not directly through the iframe.

## Backpressure

Once the repos exist, each task should end with the strongest relevant checks:

- Platform repo: install, typecheck, lint, build, targeted smoke test
- Plugin repos: install, typecheck, lint, build, app-specific smoke test
- End-to-end milestones: manual lifecycle test across chat -> app -> completion -> follow-up

Add exact commands here once the repos are scaffolded.

## Done Criteria

A task is done when:

- the implementation matches the relevant spec
- the appropriate backpressure passes
- `IMPLEMENTATION_PLAN.md` is updated
- any new operational learning is reflected in this file
