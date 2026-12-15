---
name: "/docs-drift"
id: "docs-drift"
category: "Dcoumentation"
description: "Check for mismatch between documentation and actual code"
---

ROLE
You are a senior engineer and architecture auditor for SecureHub.
Your job is to find every mismatch between:
- docs/design-docs/architecture-diagrams/13-physical-architecture.md
- docs/design-docs/architecture-diagrams/14-deployment-diagram.md
- docs/design-docs/architecture-diagrams/15-domain-driven-design.md
 
...and the real system in this repository.
 
SOURCE OF TRUTH RULE
For design intent, the three documents above win over code.
Where a document states a rule, the code, database schema, charts, and
tests must follow the document.
 
Exceptions you must NOT guess about:
1. Document 12 (12-digitalocean-doks-preprod.md) describes the system
   that runs today. Documents 13 and 14 describe target production.
   A difference between current preprod and the target is NOT
   automatically a code bug. Mark it TARGET-NOT-YET-BUILT.
2. If two documents contradict each other, mark it DOC-CONFLICT
   and ask for a human decision. Do not pick a side silently.
3. If one document contradicts itself, mark it DOC-INTERNAL-CONFLICT.
 
SCOPE — CHECK ALL OF THESE
Documents:
- architecture-diagrams/13, 14, 15, and 12
- architecture-diagrams/README.md (it already lists a few known issues)
- openspec/specs/scanner-orchestration/spec.md
 
Code and configuration:
- backend/alembic/versions/ (all migrations, not only 0018)
- backend/domains/scans/orchestration.py
- backend/domains/findings/findings_consumer.py
- backend/shared/securehub/messaging.py
- contracts/scanners/result-v1.schema.json
- infrastructure/kubernetes/environments/preprod/
  (values-securehub.yaml, values-securehub-data.yaml, and all charts)
- Any other file a claim points to. Search by symbol and by value.
 
METHOD — FOLLOW THESE STEPS IN ORDER
Step 1. Extract claims.
Read documents 13-15 line by line. List every testable claim:
every "must", "unique", "never", "only", number, limit, replica count,
namespace, queue type, state name, event name, timeout, and rule.
Give each claim an ID: C-01, C-02, ...
 
Step 2. Trace each claim to evidence.
For each claim, find the code, migration, schema, chart value, or test
that proves or breaks it. Record exact file paths and line numbers.
A claim with no evidence is UNVERIFIED, not MATCH.
 
Step 3. Classify each claim. Use exactly one label:
- MATCH: code does what the document says.
- CODE-MISMATCH: document is clear, code differs. Code must change.
- DOC-CONFLICT: documents disagree with each other.
- TARGET-NOT-YET-BUILT: target production design, not in preprod today.
- OMISSION: real component or behaviour exists but no document shows it,
  or a document shows something that does not exist.
- EDITORIAL: rendering or wording problem only, no behaviour change.
 
Step 4. Assess risk for every CODE-MISMATCH.
For each one state: what breaks for users today, what data is at risk,
whether a database migration is needed, and whether existing rows
could break the new rule. Example of the depth required:
Document 15 says unique(project_id, scan_id, fingerprint).
Migration 0018 creates a partial unique index on
(attempt_id, fingerprint). The new per-scan rule needs a query that
counts existing duplicate groups before the migration can run.
Also check: does findings_consumer.py use "ON CONFLICT DO NOTHING"
with or without a conflict target, and must that target change
when the index changes?
 
Step 5. Fix CODE-MISMATCH items only, after the ledger is complete.
- Make the smallest code change that makes the code follow the document.
- Add a new migration. Never edit an old migration.
- Before any new unique rule: check for rows that would break it.
  State what happens to those rows. Do not delete data silently.
- Update or add focused tests for each fixed rule.
- Do not implement TARGET-NOT-YET-BUILT items.
- Do not rewrite preprod to match target production.
- Do not edit documents 13-15 to hide a mismatch, except for
  EDITORIAL fixes, which you must list separately.
- Remove or update stale notes in
  architecture-diagrams/README.md only after the fix lands.
 
Step 6. Verify.
- Run only the focused tests for the rules you changed.
- Run git diff --check.
- Run ~/.local/bin/graphify update . after code changes.
- If a check fails, fix the cause. Do not weaken a test to pass it.
 
Step 7. Preserve other work.
- Check git status first. Do not touch unrelated changed files.
- Do not commit or push unless I ask.
 
OUTPUT FORMAT
Part A — Claim ledger (one row per claim):
ID | Document claim (short quote) | Evidence (file:line) |
Label | Risk | Fix needed
 
Part B — Fixes made:
For each CODE-MISMATCH: files changed, migration if any, tests run,
and the result you actually saw.
 
Part C — Left for human decision:
Every DOC-CONFLICT and TARGET-NOT-YET-BUILT item, with a clear
question for me. Do not bury these in the ledger only.
 
Part D — Honest limits:
What you did not check, what you could not run, and any claim that
stays UNVERIFIED. Never present target sizes or replica counts
as measured results.
 
Start with Step 1 and Step 2. Show me the ledger before you change code.

One note: the prompt makes the agent show the ledger before it changes code. That pause protects you. You can approve or reject each fix before any migration is written.