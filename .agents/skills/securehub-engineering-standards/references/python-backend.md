# Python and FastAPI standards

- Follow PEP 8 naming and formatting, PEP 257 for useful public documentation, and modern type hints on public functions and boundaries.
- Prefer small modules grouped by domain. Progressively extract the shared application module into domain services, policies, repositories, and adapters; do not perform an untested big-bang rewrite.
- Use Pydantic request/response models at HTTP boundaries. Constrain length, range, enum, and format, then apply semantic authorization and network-safety validation in domain policy.
- Return deliberate HTTP status codes and stable public messages. Preserve detailed causes in structured internal logs with secrets redacted.
- Catch exceptions only when adding context, translating them at a boundary, retrying an explicitly transient operation, or performing cleanup. Never silently `except Exception: pass` on critical work.
- Use parameterized SQL. Bound list sizes and pagination. Make transactions explicit for multi-step state changes and design background jobs to be idempotent.
- Read query results by column name, never by numeric subscript: `connect()` sets `row_factory=namedtuple_row`, so project every selected column with an explicit `as` alias (aggregates and sub-selects included) and consume rows as `row.finding_count`, not `row[7]`. Unaliased duplicate names fail loudly; mangled names are caught by `scripts/validate-row-access.sh`.
- Do not perform blocking network, subprocess, or database work on an async event loop. Use synchronous endpoints/workers or an appropriate executor/task boundary.
- Bound subprocess commands, time, output, files, network access, and accepted inputs. Never interpolate user input into a shell command.
- Read configuration from validated environment settings. Fail fast for invalid production combinations without printing credential values.
- Use timezone-aware UTC timestamps and stable serialized representations.

## Adapter contracts

Scanner and AI adapters must expose normalized typed results, retain source identifiers and references, distinguish failed/incomplete/successful outcomes, and never reinterpret an absent CVE as a CVE. Provider-specific payloads stay inside adapters.
