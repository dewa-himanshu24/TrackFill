# apps/web

React + Vite web app with TanStack Router (file-based routes in `src/routes/`) and TanStack Query.

## Rules

- Components render; data fetching lives in custom hooks over TanStack Query. One typed `apiClient` facade handles auth, retries and errors (M1).
- Every async screen has loading, empty, error and success states.
- Mutations are optimistic with rollback on error.
- Accessibility (WCAG 2.2 AA): keyboard access everywhere including the kanban, visible focus, labelled inputs; axe runs in Playwright.
- User-facing strings are i18n-ready; dates and currency use locale formatting.
- Budget: initial JS under 250 KB gzipped (103 KB at M0); keep routes code-split (`autoCodeSplitting`).
- `src/routeTree.gen.ts` is generated; don't edit or lint it.
