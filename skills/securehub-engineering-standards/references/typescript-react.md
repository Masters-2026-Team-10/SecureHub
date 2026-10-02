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

## Current web application conventions

- Use npm with the checked-in lock file and Node 22.9.0 (the CI version). React 18, Vite, TypeScript, React Router, Vitest, Testing Library, plain CSS, ESLint, and Prettier are the active toolchain. From `frontend/web`, run `npm ci --ignore-scripts`, `npm run dev` (with the local Docker stack on port 8080), and the validation commands below. Vite serves on `http://127.0.0.1:5173` and proxies `/api` to the local stack; Docker/Nginx serves `http://localhost:8080`.
- `src/App.tsx` owns route-level composition and loading; `src/routes.ts` owns path construction and matching. Preserve URL state for the active project and selected scan. Use `navigate`/route helpers, not manual pathname tests or duplicated strings. Unknown paths show not found; protected paths redirect unauthenticated users to `/login` and return after sign-in. Backend membership checks remain authoritative.
- `src/features/<domain>` owns domain components, hooks, and feature-local types. `src/components` contains reusable presentational controls; `src/layout` contains the shell, sidebar, and top bar; `src/hooks` contains reusable lifecycle hooks. Put shared contracts in `src/types`, endpoint calls in `src/api/endpoints`, and transport/error handling in `src/api/client.ts`. Do not add generic `utils` or a component abstraction for one use.
- Use the single API client; it sends the HttpOnly session cookie, serializes JSON, normalizes failures, and accepts `AbortSignal`. Validate untrusted responses at the boundary when a field is security- or control-flow-sensitive. Use typed request/response DTOs at API boundaries and domain types in UI code. Avoid `any` and do not log raw API payloads. Do not retry mutations automatically; bounded retries are appropriate only for explicitly idempotent reads. Cancel obsolete reads on route/project changes. Poll only while mounted, stop in hidden tabs, and avoid overlapping requests.
- Session state lives in `AuthProvider`; the browser never reads the HttpOnly cookie or stores credentials. Restore via `/v1/auth/me`; a 401 requires sign-in. Use project-specific URL parameters for project data; localStorage may hold only a non-sensitive last-project preference, never the authority for access. Treat frontend environment values as public.
- Use local component state for transient UI; shared context only for true cross-page concerns such as authentication. API responses are server state, route/query parameters are shareable URL state, and form values/pending/validation are form state. Do not add a global state or form library merely to avoid small prop chains. Client validation improves usability; the server validates and authorizes all inputs.
- Extend existing CSS tokens in `src/styles/tokens.css` and shared rules before adding one-off styles. Use semantic page headings, labels, keyboard-operable controls, visible focus, and the existing modal/tab patterns. Check breakpoints in `src/styles/responsive.css`, mobile/tablet/desktop overflow, and reduced-motion behaviour. Avoid raw HTML injection; render scanner and AI text as plain text.
- Show initial loading, background refresh, pending mutations, empty states, and actionable errors consistently. Do not swallow unexpected failures or disclose secrets in messages or console logs. Upload support is not implemented; if added, validate size/type both client- and server-side and provide progress/cancellation.

## Validation

Run `npm run format`, `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` before completing frontend work. CI runs the non-mutating checks in that order. Inspect affected URLs, back/forward navigation, authentication, API connectivity, and responsive layouts manually when practical. Do not claim a check passed unless it ran successfully.
