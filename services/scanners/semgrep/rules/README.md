# Bundled SAST rules

The Semgrep worker scans with the SecureHub rule in `../rules.yml` and the 183
vendored GitLab SAST rules in `gitlab/`. The vendored files are copied unchanged
from commit `53bf5cf6df3c51b6c02110f5a638b5e6213666cd` of
https://gitlab.com/gitlab-org/security-products/sast-rules. Each path under
`gitlab/` is the same path in that upstream repository, and each YAML file
retains its upstream license and source header. Updates must review those
headers and pin a new commit; do not pull live registry rules at scan time.

| Directory | Rules | License header |
| --- | ---: | --- |
| `gitlab/javascript/` | 11 | MIT, GitLab Inc. (8 also target TypeScript) |
| `gitlab/python/` | 68 | MIT, GitLab Inc. |
| `gitlab/java/` | 55 | MIT, GitLab Inc. |
| `gitlab/go/` | 27 | 26 Apache 2.0, gosec; 1 MIT, GitLab Inc. |
| `gitlab/csharp/` | 22 | MIT, GitLab Inc. |

`GITLAB-LICENSE.txt` contains the upstream repository license, including the
MIT terms. `APACHE-2.0-LICENSE.txt` contains the Apache 2.0 terms for the Go
rules. Both are included in the worker image. The GitLab Enterprise rules and
the other license-grouped directories are excluded.

This is a rule-based baseline for the languages above. A successful scan means
Semgrep scanned at least one supported file and returned a valid report without
scan errors. Zero findings means none of these rules matched; it is not a
guarantee that the repository has no vulnerabilities. Rules may also report
potential issues that need human review.
