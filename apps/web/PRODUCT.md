# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Tech professionals in India with 1–8 years of experience, running a job search of 20–100 applications. They save postings while browsing (LinkedIn, Naukri, Instahyre, Wellfound, Cutshort, company career pages), apply in bursts, and come back to the web app to see where each application stands and what to follow up on. Second market later: the same people in the US (Greenhouse, Lever, Workday).

## Product Purpose

TrackFill is a job search companion: a Chrome extension that saves the posting you are reading and fills repetitive application fields when you click Fill, and a web app with a kanban tracker, a list, a profile, reminders, billing and (later) stats and AI drafts. Success is a user who always knows the state of every application and never misses a follow-up.

## Positioning

Built for India first. Naukri, Instahyre, Cutshort and Indian ATS portals are supported sites, and Indian application questions (CTC in lakhs, notice period, preferred cities) are first-class fields, not afterthoughts.

## Operating Context

- Saving happens in the extension (popup, side panel, a Save button on supported boards); the web app is where the search is reviewed and managed.
- The board (`/board`) is the home screen; the list (`/jobs`) is for searching and filtering.
- Reminders arrive by email and Chrome notification at 9:00 the user's time.
- Free plan: 30 active jobs; Pro: ₹249/month, ₹1,499/year, or a ₹599 3-month pass. US price shown as "coming soon".

## Capabilities and Constraints

- Hard product rules (PROMPT.md §1): the extension reads only the page in view and only on a click; nothing is injected on linkedin.com; autofill never submits; AI output is an editable, labelled draft; data is never sold or shown to recruiters.
- Out of scope: auto-apply, bulk apply, scraping, recruiter features, ads.
- WCAG 2.2 AA; keyboard access everywhere including the kanban; axe runs in Playwright.
- Initial JS under 250 KB gzipped; React, Tailwind CSS 4, TanStack Router and Query.
- Strings are i18n-ready; dates and money use locale formatting (INR first).

## Brand Commitments

- Name: TrackFill. No logo, mark or brand colour exists yet; all are open.
- Tone chosen by the user (2026-12-16): calm and professional.
- Voice: quietly encouraging. Plain, short sentences, no hype; acknowledges that job searching is stressful and marks good moments lightly.

## Evidence on Hand

No testimonials, customers, usage numbers or press. None may be invented.

## Product Principles

1. Know where every application stands at a glance, and what to do next.
2. The user stays in control: nothing is sent, submitted or applied without a click.
3. India-first details are the default, not a setting.
4. Calm over busy: a stressful search deserves a quiet tool.

## Accessibility & Inclusion

WCAG 2.2 AA, keyboard-only and screen-reader use of every flow (including drag and drop with announcements), reduced-motion support.
