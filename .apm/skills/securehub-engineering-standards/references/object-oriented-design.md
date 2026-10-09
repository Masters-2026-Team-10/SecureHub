# Object-oriented and domain design

Use objects where identity, lifecycle, invariants, or interchangeable behavior justify them. A stateless transformation is usually clearer as a typed function.

## SOLID, applied pragmatically

- **Single responsibility:** a unit owns one cohesive reason to change. Separate HTTP transport, authorization, orchestration, scanner/provider adapters, domain policy, and persistence.
- **Open/closed:** add scanners and AI providers through registries and stable interfaces instead of growing type-specific conditionals.
- **Liskov substitution:** implementations must honor the same inputs, outputs, errors, security rules, and side-effect expectations as their interface.
- **Interface segregation:** prefer narrow capabilities such as `ScannerClient`, `FindingRepository`, or `AIProvider` over a universal service object.
- **Dependency inversion:** domain orchestration depends on protocols/interfaces. Construct concrete HTTP, database, and provider adapters at the application boundary.

## Modeling rules

- Use an entity when identity and lifecycle matter; use an immutable value object for validated values such as scan target, severity, role, or schedule.
- Keep invariants close to the model or policy that owns them. Do not duplicate authorization or target-validation rules across UI and services.
- Favor composition and delegation over inheritance. Use inheritance only for a genuine substitutable relationship.
- Encapsulate state changes behind intention-revealing operations. Avoid public mutable bags whose valid state depends on caller discipline.
- Keep dependencies pointed inward: transport and infrastructure depend on application/domain contracts, not the reverse.
- Avoid service locators, implicit globals, cyclic imports, and constructors that perform network or database work.

## Review questions

- Does this abstraction represent a stable business or technical boundary?
- Can a new scanner/provider be added without editing unrelated implementations?
- Can policy be tested without Docker, HTTP, or a live database?
- Are invalid states rejected at construction or the nearest trust boundary?
- Is behavior located with its owner, or scattered across UI, routes, workers, and SQL?
