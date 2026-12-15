# 0014. Profile field encryption with AES-256-GCM and versioned keys

Status: Accepted · Date: 2026-12-14

## Context

PROMPT.md §3.2 and §4: sensitive profile fields (CTC, salary, demographic answers) are encrypted at rest with app-level AES-GCM, the key comes from the environment, and rows carry a key version. They must never appear in logs.

## Decision

- **Which fields**: current CTC, expected CTC, desired salary and the voluntary self-identification answers. Contact details, links, skills and work authorization are not encrypted: they are what the user puts on every application, and search or display may need them.
- **Cipher**: AES-256-GCM from `node:crypto`, a fresh 12-byte IV per value. Each value is stored as one `text` column, `base64(iv ‖ ciphertext ‖ tag)`. The user id and field name are the additional authenticated data, so a ciphertext copied to another row or column fails to decrypt.
- **Keys**: `PROFILE_ENCRYPTION_KEYS` holds versioned keys, `"1:<base64 32 bytes>,2:<…>"`. The highest version encrypts; any listed version decrypts. Each profile row has `key_version`; every save re-encrypts all of the row's fields with the current key, so a row never mixes versions. Rotation: add a new version, deploy, re-save rows (a worker job in a later milestone), then drop the old key.
- **Validation**: the env module refuses a key that isn't exactly 32 bytes, and refuses the development key in production.
- **Money** is encrypted as JSON `{ amountMinor: "<integer string>", currency }`, matching the `{ amount_minor, currency }` shape of §3.2.
- **Logs**: the decrypted values exist only inside the profile service and the response; the field names are added to the pino redaction list.

## Alternatives

- **Postgres pgcrypto**: the key would travel in SQL and could land in query logs.
- **A KMS with data keys (envelope encryption)**: right for production at scale; the versioned keyring keeps the door open (a KMS-wrapped key can become a new version) without a cloud dependency now.
- **Encrypting the whole profile as one blob**: simpler, but nothing could be read without decrypting everything, and every change rewrites every secret.
