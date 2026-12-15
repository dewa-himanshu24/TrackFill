# Security

Threat model, the §5.3 checklist, encryption, secrets and review findings.

> Encryption written in M3; the threat model, checklist and review come in M7.

## Threat model

TODO (M7): written when this is built.

## Checklist

TODO (M7): written when this is built.

## Encryption

Profile fields ([ADR 0014](planning/decisions/0014-profile-field-encryption.md)):

- Encrypted: current CTC, expected CTC, desired salary and the self-identification answers. Stored as `base64(iv ‖ ciphertext ‖ tag)`, AES-256-GCM with a fresh 12-byte IV; the additional data is `<user id>:<field>`, so a value copied to another row or column doesn't decrypt.
- Keys: `PROFILE_ENCRYPTION_KEYS` = `"<version>:<base64 32 bytes>,…"`. The highest version encrypts, any listed version decrypts; rows record `key_version`, and each save re-encrypts the row. Production refuses the development key. Rotation: add a version, deploy, re-save rows, drop the old key.
- The integration test reads the raw row and checks that no salary or self-ID answer appears in plain text.
- Logs: `*.currentCtc`, `*.expectedCtc`, `*.desiredSalary`, `*.selfId`, `*.fullName` and `*.fileName` are redacted (`packages/shared/src/logging.ts`).

Résumés ([ADR 0015](planning/decisions/0015-resume-storage.md)): a private bucket, one object per user under a random key; PDFs only (checked by their first bytes), 5 MB at most. The web app gets 5-minute signed links; the extension downloads through the API with its bearer token. Profile responses are `cache-control: no-store`.

Autofill sends the profile only into the extension's isolated world, never to page scripts, and stores nothing in the extension ([ADR 0016](planning/decisions/0016-autofill.md)).

## Secrets

TODO (M7): written when this is built.

## Review findings

TODO (M7): written when this is built.
