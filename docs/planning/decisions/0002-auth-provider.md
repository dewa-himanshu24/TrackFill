# 0002. Better Auth for Google sign-in

Status: Accepted (implementation in M1) · Date: 2026-12-14

## Context

Users sign in with Google on the web app, with HTTP-only cookie sessions (PROMPT.md §3.1). The extension gets tokens through a handoff (§7.5). Auth.js is in maintenance mode under the Better Auth team.

## Decision

Use Better Auth with its Google provider and Drizzle adapter, mounted in the Fastify API. The extension token exchange (`/v1/extension/token`) is our own endpoint on top of Better Auth sessions.

## Alternatives

- Auth.js: in maintenance mode.
- Hand-rolled OAuth: more security-sensitive code to own.
- Hosted identity (Clerk, Auth0): another subprocessor holding user data and a per-user cost.

## Consequences

- The session and account table shapes follow Better Auth's schema; M1 records the final schema in `docs/db/schema.md`.
- Before M1 starts, you need to create a Google OAuth client for local development (see `.env.example` once M1 adds the variables).
