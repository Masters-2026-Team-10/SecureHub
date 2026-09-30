## Summary

Describe the user or operational outcome and the owning SecureHub domain.

## Verification

List the exact commands and manual checks performed. Explain any check that was not run.

## Engineering standards checklist

- [ ] I read `skills/securehub-engineering-standards/SKILL.md` and the relevant routed references.
- [ ] The change has a focused responsibility and uses the simplest maintainable design.
- [ ] New abstractions represent stable boundaries; composition is preferred over unnecessary inheritance.
- [ ] Authentication, authorization, validation, secret handling, and project isolation were considered.
- [ ] API, scanner, event, database, or environment changes are backward-compatible or documented/versioned.
- [ ] Tests cover the changed behavior and important negative paths.
- [ ] Relevant backend, frontend, contract, and/or acceptance checks pass.
- [ ] User-facing behavior, commands, configuration, and architecture documentation are updated where needed.
- [ ] No credentials, personal data, private source, generated dependencies, or unrelated files are included.

## Risk and rollback

Describe security, data, deployment, compatibility, and operational risks. State how the change can be safely rolled back.
