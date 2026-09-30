# TypeScript and React standards

- Enable strict TypeScript as the frontend is decomposed. Define API/domain types and avoid `any`; isolate unavoidable untyped data behind runtime validation and a typed adapter.
- Use descriptive camelCase values/functions, PascalCase components/types, `use`-prefixed hooks, and uppercase constants only for true constants.
- Keep components focused. Extract domain hooks, API clients, layouts, and reusable controls when a component mixes fetching, mutation, navigation, and substantial rendering.
- Treat props and state as immutable. Use functional state updates when the next value depends on the previous value.
- Effects synchronize with external systems; derived display data belongs in render or memoization. Include complete dependencies and cleanup subscriptions/timers.
- Represent loading, empty, error, disabled, and success states explicitly. Prevent duplicate submissions and surface actionable errors.
- Use semantic HTML, labels, keyboard operation, visible focus, useful accessible names, sufficient contrast, and reduced-motion support.
- Design responsive layouts from content needs, not screenshots alone. Avoid fixed widths that clip; use `minmax(0, 1fr)`, wrapping, overflow control, and tested breakpoints.
- Keep design tokens and reusable patterns in CSS. Avoid scattered inline styles and specificity escalation.
- Never render untrusted HTML directly. Treat scanner evidence, repository content, document text, and AI output as untrusted plain data.

## API use

Centralize authentication, error translation, cancellation, and response parsing in the API client. Do not store provider keys or privileged tokens in frontend code or browser storage.
