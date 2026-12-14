# 0008. Fractional string keys for card order

Status: Accepted (approved 2026-12-14) · Date: 2026-12-14

## Context

Cards are reordered within and across kanban columns (PROMPT.md §3.4), with optimistic updates. `jobs.position` must make a move cheap and safe under concurrent edits.

## Decision

`jobs.position` is a text key that sorts with byte (`COLLATE "C"`) order. A move computes a key between the neighbours' keys, so only the moved row changes. Keys come from a small pure module in `packages/shared` (base-62 midpoint between two keys), tested with property-style cases. The client sends the neighbours' ids, not a key, and the server computes the key, so clients can't corrupt the order.

## Alternatives

- Integer positions: a move renumbers every card after it.
- Floats: run out of precision after repeated moves between the same two cards.

## Consequences

- Keys grow by about one character per repeated insert between the same neighbours. That's harmless at board sizes; a rebalance can be added later if ever needed.
