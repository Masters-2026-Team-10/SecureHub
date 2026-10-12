## Summary

Describe the user or operational outcome and the owning SecureHub domain.

## Changes and dependencies

Summarize the substantive implementation changes. List new or updated dependencies, or state "None".

## Verification

List the exact commands and manual checks performed. Explain any check that was not run.

For frontend changes, record results for `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run budget` from `frontend/web/`. Note affected URLs, back/forward navigation, keyboard access, and mobile/desktop layout checks where relevant. Read `frontend/web/AGENTS.md` before editing the UI.

## Reviewer focus and deferred work

List the behavior or files that need focused review and any known gaps left for a separate change. Do not mark pending CI or unperformed manual checks as passed.

## Engineering standards checklist

- [ ] I read `.apm/skills/securehub-engineering-standards/SKILL.md` and the relevant routed references.
- [ ] Frontend: I read `securehub-frontend-shared` and the affected `securehub-page-*` skill, and updated that skill (then ran `apm install`) if the page's route, data, roles or rules changed.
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
