# 0015. Résumé storage: private bucket, uploads through the API

Status: Accepted · Date: 2026-12-14

## Context

PROMPT.md §3.2 and §5.3: a résumé PDF per profile; PDF only, size limit, content-type sniffing, private bucket, short-lived signed URLs. Autofill attaches it to file inputs (§3.5). Locally RustFS stands in for Cloudflare R2 (ADR 0006).

## Decision

- **One résumé per user**, replaced on upload. Objects live at `resumes/<userId>/<uuid>.pdf` in a private bucket; the database keeps the key, original file name, size and upload time.
- **Uploads go through the API** (`PUT /api/v1/profile/resume`, raw `application/pdf` body, at most 5 MB), not a presigned upload URL, so the server checks the bytes before storing them: the body must start with `%PDF-`. Nothing else is accepted, whatever the browser says the type is.
- **Downloads**: the web app gets a signed GET URL valid for 5 minutes (`GET /api/v1/profile/resume`). The extension downloads through the API instead (`GET /api/v1/profile/resume/file`, bearer token), because it has host permission for the API origin and not for the bucket.
- **Storage adapter**: an `ObjectStorage` interface (`put`, `get`, `delete`, `signedUrl`) with an S3 implementation (`@aws-sdk/client-s3`, works with RustFS and R2) and an in-memory fake for tests.
- Replacing or deleting a résumé deletes the old object after the database update commits.

## Alternatives

- **Presigned PUT from the browser**: no server load, but the content can't be checked before it's stored.
- **Storing PDFs in Postgres**: simple, but bloats backups and the database; object storage is what §5.3 asks for.
