# 0012. Job descriptions are stored as plain text

Status: Accepted · Date: 2026-12-14

## Context

PROMPT.md §3.3 captures a "description (sanitized, max size)" and §5.3 asks to strip scripts and styles and render as text or sanitized HTML. Descriptions come from arbitrary pages.

## Decision

The parsers convert description HTML to plain text before anything leaves the page: block elements become line breaks, list items become "• " lines, scripts, styles and other non-content elements are dropped, whitespace is collapsed, and the result is cut to `JOB_LIMITS.description` (50,000 characters). The API stores text, and the web app renders it as text (`white-space: pre-line`).

## Alternatives

- **Sanitized HTML** (DOMPurify on save and render): keeps bold and links, but adds a sanitizer to two apps, and a sanitizer bug becomes stored XSS.

## Consequences

- Formatting beyond paragraphs and bullets is lost; links appear as their text.
- No HTML sanitizer dependency.
