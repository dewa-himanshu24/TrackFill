# 0006. RustFS instead of MinIO for local object storage

Status: Accepted (approved 2026-12-14; replaces MinIO named in PROMPT.md §2) · Date: 2026-12-14

## Context

PROMPT.md §2 names MinIO for local S3-compatible storage (standing in for Cloudflare R2). The `minio/minio` GitHub repository is archived and its Docker Hub images are no longer available, so `docker compose` cannot pull it.

## Decision

Use RustFS (`rustfs/rustfs:1.0.7`, Apache-2.0, actively maintained), an S3-compatible server with MinIO-style configuration, as the `object-storage` service in `compose.yaml`. Application code talks to it only through the S3 API and our storage adapter (M3), so the choice stays swappable.

## Alternatives

- SeaweedFS: S3-compatible and Apache-2.0, but more moving parts for a single-node dev setup.
- Adobe S3Mock: built for tests, not for browsing files during development.
- Cloudflare R2 directly in development: needs real credentials and network for every developer.

## Consequences

- Nothing in M0 uses object storage yet; the service is first exercised in M3 (résumé upload).
- Not yet run locally, because Docker isn't installed on the dev machine.
