# Pull-request handoff

Use this convention for code changes handed to reviewers. A Git push updates a branch; it does not create or update a pull-request description, post a comment, or reply to an inline review thread.

## Before the handoff

- Confirm the branch, target repository, diff, and remote state. Preserve unrelated changes; do not force-push or merge without explicit authorization.
- Run the checks relevant to the change. Report exact results and distinguish local checks from GitHub CI; a pending check is not a pass.
- Check whether a PR already exists for the branch before creating one or posting. Never claim a PR action succeeded until its URL or comment permalink is verified.

## Where the summary belongs

- **New PR:** put the structured summary in the PR description, following `.github/pull_request_template.md`.
- **Existing PR with substantial new commits:** add a top-level Conversation comment summarizing what changed since the previous review, checks rerun, risks, and reviewer focus. Update the PR description as well if its overall scope or status is now inaccurate.
- **Inline review question:** reply in that thread with the specific answer or fix; a top-level summary does not resolve the thread. Do not mark a conversation resolved on a reviewer's behalf unless requested.
- **Summary requested for an existing PR:** post it to that PR when the user requests a PR comment or asks to hand off pushed changes for review. Supplying copy-ready text only in chat is not the same action. If GitHub access is unavailable, say so and provide the text and target PR link for manual posting.

## Minimum summary

State the outcome and owning area, key implementation changes, new dependencies, tests and exact validation results, checks not run or still pending, reviewer checklist, security/compatibility risks, and rollback approach. Link the relevant commit or PR when useful. Never include secrets, private source, sensitive scan evidence, or misleading checked boxes.

After posting, verify the PR or comment permalink and report it to the user. Do not post duplicate comments after an uncertain response; first read the PR conversation to check whether the prior attempt succeeded.
