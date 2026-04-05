# ChatBridge Docs

These are the authoritative ChatBridge docs for the platform, plugin contract, and third-party developer workflow.

## Read In This Order

If you are trying to understand the system quickly:

1. [chatbridge-architecture.md](./chatbridge-architecture.md)
2. [chatbridge-plugin-api.md](./chatbridge-plugin-api.md)
3. [third-party-app-submission.md](./third-party-app-submission.md)
4. [chatbridge-local-setup.md](./chatbridge-local-setup.md)

## Which Doc To Use

- [chatbridge-architecture.md](./chatbridge-architecture.md)
  - use this for the host/app boundary, session model, auth boundary, and safety model
- [chatbridge-plugin-api.md](./chatbridge-plugin-api.md)
  - use this for manifests, bridge messages, registration endpoints, and capability routes
- [third-party-app-submission.md](./third-party-app-submission.md)
  - use this if you are building a third-party app or guiding an app-developer agent
- [chatbridge-local-setup.md](./chatbridge-local-setup.md)
  - use this to run the platform locally with sibling plugin repos

## Reviewer Proof

For reviewer-facing proof of the registration and publication workflow, use:

- [../submission/REGISTRATION_REVIEW_VERIFICATION.md](../submission/REGISTRATION_REVIEW_VERIFICATION.md)

## Inherited upstream docs

The platform repo was originally forked from Chatbox. Some documents under this `docs/` tree, especially under `docs/technical/`, are inherited upstream product or implementation notes.

Those inherited documents are **not** the source of truth for the ChatBridge submission and may still describe Chatbox-specific behavior, provider systems, or desktop-era details that ChatBridge no longer exposes in its user-facing product.
