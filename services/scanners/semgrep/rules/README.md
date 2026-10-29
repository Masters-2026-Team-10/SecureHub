# Semgrep rules

The worker loads both rule packs from `/rules`:

- `securehub/` contains 10 rules written for SecureHub.
- `gitlab/` contains 183 vendored GitLab SAST rules.

## SecureHub rules

| Rule file | Checks |
| --- | --- |
| `securehub/web/javascript.yml` | JavaScript/TypeScript command execution through `exec` and `execSync` |
| `securehub/mobile/android-java.yml` | Android Java WebView SSL bypasses, empty server-trust callbacks, and JavaScript bridges |
| `securehub/mobile/android-kotlin.yml` | Android Kotlin WebView SSL bypasses, empty server-trust callbacks, and JavaScript bridges |
| `securehub/mobile/ios-swift.yml` | Direct construction of server-trust credentials in Swift |
| `securehub/mobile/mobile-config.yml` | Android cleartext traffic and iOS App Transport Security exceptions |

The mobile rules are a starting baseline, not full OWASP MASVS coverage.
Some flagged APIs and settings can be appropriate in context, so review
findings before treating them as vulnerabilities.

## Vendored GitLab rules

The GitLab rules are copied unchanged from commit
[`53bf5cf6df3c51b6c02110f5a638b5e6213666cd`](https://gitlab.com/gitlab-org/security-products/sast-rules/-/tree/53bf5cf6df3c51b6c02110f5a638b5e6213666cd)
of the upstream repository. Paths and source headers are preserved.

| Directory | Rules | License |
| --- | ---: | --- |
| `gitlab/javascript/` | 11 | MIT, GitLab Inc. (8 also target TypeScript) |
| `gitlab/python/` | 68 | MIT, GitLab Inc. |
| `gitlab/java/` | 55 | MIT, GitLab Inc. |
| `gitlab/go/` | 27 | 26 Apache 2.0, gosec; 1 MIT, GitLab Inc. |
| `gitlab/csharp/` | 22 | MIT, GitLab Inc. |

The worker image includes [`GITLAB-LICENSE.txt`](gitlab/GITLAB-LICENSE.txt)
and [`APACHE-2.0-LICENSE.txt`](gitlab/APACHE-2.0-LICENSE.txt). GitLab
Enterprise rules and other license-grouped directories are excluded.

When updating this pack, review the license and source headers and pin the new
upstream commit. The worker does not fetch rules from a registry at scan time.

## Interpreting results

A scan is complete only when Semgrep reports at least one scanned supported
file and no scan errors. No findings means these rules did not match; it does
not prove that the repository is vulnerability-free. Review findings in the
context of the code and configuration.
