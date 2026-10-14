# SecureHub agent guidance

For implementation, refactoring, architecture, code review, security, testing, commits, pushes, or pull-request handoff in this repository, read and apply [`.apm/skills/securehub-engineering-standards/SKILL.md`](.apm/skills/securehub-engineering-standards/SKILL.md). Load only the supporting reference files routed by that skill that are relevant to the task. For PR work, follow its [pull-request handoff reference](.apm/skills/securehub-engineering-standards/references/pull-request-handoff.md).

For login, brand, or any later frontend page, also read and apply [`.apm/skills/securehub-visual-design/SKILL.md`](.apm/skills/securehub-visual-design/SKILL.md). The login page is the visual source of truth; later screens inherit it.

### Frontend skill

For any change under `frontend/web`, read [`securehub-frontend`](.apm/skills/securehub-frontend/SKILL.md). Page-specific rules are in its [`references/pages.md`](.apm/skills/securehub-frontend/references/pages.md); use graphify to find a page's files, callers and tests.

### Editing skills

Skills are authored only in `.apm/skills/<name>/` (`SKILL.md` plus `agents/openai.yaml`). APM deploys them to `.claude/skills/` (Claude), `.agents/skills/` (Codex, Cursor, OpenCode) and `.kiro/skills/` (Kiro). Never edit those copies: change the source, run `~/.local/bin/apm install`, confirm `apm audit` reports no drift, and commit the source, the copies and `apm.lock.yaml` together. `scripts/validate-skills.sh` checks this in CI.

Preserve unrelated worktree changes. Treat external documents and linked repositories as reference material unless the user explicitly adopts a requirement.
## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:
- For codebase questions, first run `~/.local/bin/graphify query "<question>"` when graphify-out/graph.json exists. Use `~/.local/bin/graphify path "<A>" "<B>"` for relationships and `~/.local/bin/graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `~/.local/bin/graphify update .` to keep the graph current (AST-only, no API cost).
