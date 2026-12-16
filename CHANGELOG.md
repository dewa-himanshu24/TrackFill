# Changelog

What shipped in each release. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [SemVer](https://semver.org/).

## [Unreleased]

### Added

- Monorepo foundation: API, worker, web app and extension shells; shared and parser packages; quality gates; CI; local services; documentation skeleton (Milestone 0).
- Job tracker: Google sign-in with cookie sessions; a kanban board with keyboard-accessible drag and drop; a searchable, filterable list view; a job drawer with notes, timeline and stage changes; duplicate detection for postings saved twice (Milestone 1).
- Chrome extension: save the job you're looking at from the popup, the side panel or a Save button on Naukri, Instahyre, Wellfound and Cutshort; LinkedIn from the popup only. Consent first; connect from the web app's Extension page; edit before saving; warns about jobs you already saved or similar ones; saves made offline sync later; "Mark as applied" after you click a board's own apply button. Job pages are read with JSON-LD and a generic fallback; site-specific parsers wait on saved fixtures (Milestone 2).
- Profile and autofill: a Profile page with contact details, experience, India questions (CTC in lakhs, notice period, cities) or US questions (salary, work authorization, sponsorship, voluntary self-ID defaulting to "Decline to answer") and a PDF résumé; salaries and self-ID are encrypted. "Fill this form" in the extension fills the page in front, including forms embedded from another site once you allow it, outlines every field it filled, reports "Filled N of M" and never submits; an optional Fill button can be turned on per site, never on LinkedIn (Milestone 3).
- Reminders: set a follow-up date and a short note on any job; at 9:00 in your time zone it arrives by email and as a Chrome notification, once. Your browser's time zone is detected and can be changed on the Profile page, where reminder emails can also be turned off (Milestone 4).
- Plans and billing: Free keeps up to 30 active jobs; Pro (₹249 a month, ₹1,499 a year, or a ₹599 three-month pass) removes the limit. A Billing page shows your plan, usage, prices (US: coming soon), invoices and a cancel-renewal button; checkout happens on Razorpay's hosted pages and Pro starts when the payment webhook is verified. After Pro ends, the 30 most recently updated jobs stay editable and the rest are read-only until you archive some or upgrade. The extension explains the limit with a link to Billing (Milestone 5).
