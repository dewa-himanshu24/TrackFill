# Roadmap

Milestones, later items and what is out of scope. Task-level status lives in [planning/milestones.md](../planning/milestones.md).

| Milestone                      | Scope                                                                                                            | Status      |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------- | ----------- |
| M0 Foundation                  | Monorepo, tooling and quality gates, local services, CI skeleton, docs skeleton                                  | In review   |
| M1 Auth, data and tracker      | Schema, Google sign-in, user-scoped repositories, jobs API, kanban and list, job events, seed data               | Not started |
| M2 Extension: save jobs        | Token handoff, popup and side panel, site registry, parsers, duplicate check, offline queue, consent             | Not started |
| M3 Profile and autofill        | Country-specific profile with encryption, résumé upload, field matcher, autofill across frames                   | Not started |
| M4 Reminders and email         | BullMQ worker, delayed reminders by time zone, email templates, Chrome notifications                             | Not started |
| M5 Plans, billing and limits   | `plans.ts`, limit enforcement, Razorpay checkout and webhooks, billing page                                      | Not started |
| M6 AI features                 | LLM client, cover letter, answers, match score, quotas, cost logging, saved answers                              | Not started |
| M7 Stats, polish and hardening | Stats, accessibility, performance budgets, security review, Sentry and PostHog, privacy pages, export and delete | Not started |
| M8 Launch readiness            | Staging deploy, production plan, Chrome Web Store listing, pre-launch checklist                                  | Not started |

## Later (not built until asked)

Greenhouse and Lever autofill adapters for the US, US pricing through a merchant of record, Workday support, Firefox and Edge releases, Gmail sync, team plans for colleges and bootcamps.

## Out of scope

Auto-apply, bulk apply, scraping search results, LinkedIn page injection, Gmail inbox reading, recruiter-facing features, ads.
