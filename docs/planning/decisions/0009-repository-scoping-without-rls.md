# 0009. User scoping in the repository layer, without Postgres RLS

Status: Accepted (approved 2026-12-14) · Date: 2026-12-14

## Context

User A must never read or change user B's data (PROMPT.md §4, §6). Postgres Row-Level Security could enforce this a second time in the database.

## Decision

Scoping lives only in the repository layer. Each repository function takes the user id as a required first argument and includes it in every `WHERE`. Routes never touch tables. A dedicated scoping test suite (integration, real Postgres) tries every endpoint across two users.

## Alternatives

- RLS as well: needs a per-request setting on each pooled connection and more complex migrations.

## Consequences

- A repository bug could leak data, so the scoping suite is mandatory for every new user-owned table and endpoint.
- RLS can still be added later without changing the API.
