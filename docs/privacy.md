# Privacy

Data inventory, consent, DPDP and US state laws, subprocessors.

> The profile inventory was written in M3; consent records, the legal sections and subprocessors come in M7.

## Data inventory

| Data                                                                                      | Where                                         | Why                                 | Protection                                                     |
| ----------------------------------------------------------------------------------------- | --------------------------------------------- | ----------------------------------- | -------------------------------------------------------------- |
| Name, email (Google sign-in)                                                              | `users`                                       | The account                         | Scoped by user; deleted with the account                       |
| Saved jobs, notes, timeline                                                               | `jobs`, `job_events`                          | The tracker                         | Scoped by user                                                 |
| Profile contact details: name, email, phone, city, links                                  | `profiles`                                    | Autofill                            | Scoped by user; name redacted from logs                        |
| Experience, skills, notice period, preferred cities                                       | `profiles`                                    | Autofill                            | Scoped by user                                                 |
| Work authorization, sponsorship, relocation (US)                                          | `profiles`                                    | Autofill                            | Scoped by user                                                 |
| Current and expected CTC, desired salary                                                  | `profiles.*_encrypted`                        | Autofill                            | AES-256-GCM, redacted from logs                                |
| Voluntary self-identification (gender, ethnicity, veteran, disability), default "decline" | `profiles.self_id_encrypted`                  | US forms ask; answering is optional | AES-256-GCM, redacted from logs                                |
| Résumé PDF and its file name                                                              | Object storage (private), `profiles.resume_*` | Attached by autofill                | Private bucket, 5-minute signed links, name redacted from logs |
| Extension tokens                                                                          | `extension_tokens` (hashes only)              | Connecting the extension            | SHA-256 hashes; revoked on sign-out                            |

Deleting the account deletes the profile row (cascade); deleting the résumé object on account deletion is part of the M7 deletion job.

## Consent

TODO (M7): written when this is built.

## DPDP Act

TODO (M7): written when this is built.

## US state privacy laws

TODO (M7): written when this is built.

## Subprocessors

TODO (M7): written when this is built.

## Breach procedure

TODO (M7): written when this is built.
