# UX flows

Save a job, fill a form, upgrade and onboarding.

## Save a job

Written in M2 in [extension.md](../architecture/extension.md): consent → connect → popup reads the tab on open (side panel on "Read this page") → edit → Save, with the duplicate and offline outcomes.

## Fill a form

1. **Profile** (web app, Profile page): contact details and links, experience and skills, then the country questions. India: current and expected CTC in lakhs, notice period, preferred cities. US: desired salary, work authorization, sponsorship, relocation, and voluntary self-identification, where every answer starts at "Decline to answer". One PDF résumé, up to 5 MB. Salaries and self-ID are encrypted. Save is optimistic; a failed save puts the old values back and says why next to each field.
2. **Fill** (popup or side panel, any ordinary page): "Fill this form". The page's fields are filled and outlined; the card says "Filled 6 of 8 fields. Check them, then submit yourself." Fields that already had a value are left as they were. Nothing is submitted.
3. **Nothing filled** on a page with a form: the card links to the Profile page.
4. **Form embedded from another site** (an ATS iframe): "This form is inside boards.greenhouse.io. Allow TrackFill there to fill it." → "Allow on boards.greenhouse.io" (Chrome's permission prompt) → filled again.
5. **Per-site button**: the card's checkbox "Show a Fill button on <host>" (Chrome's permission prompt the first time). On that site, pages with an application form show a "Fill with TrackFill" button at the bottom right; clicking it fills the page and shows "Filled N of M". Unticking the box removes the button.
6. **Refusals**: LinkedIn and browser pages show "TrackFill doesn't fill forms on this page."; a signed-out extension asks to connect again.

## Upgrade

TODO (M5): written when this is built.

## Onboarding

TODO (M6): written when this is built.
