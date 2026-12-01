# CareCycle TODO

Design: Apothecary Ledger — cream paper tones (#F3EBDD), ink-green accents (#2F5D50), Fraunces display type; trustworthy, calm, human, not clinical.

- [x] **Accounts and patient profiles** — Manus login. Manage one or more people being cared for (name, age, conditions, allergies, timezone), each with their own medicines, schedules and history. Users only see their own patients.
- [x] **Prescription scanning** — Upload or photograph a prescription and the AI pulls out each medicine's name, strength, dosage, frequency and duration. The user reviews the result, then turns it into scheduled medicines in one step.
- [x] **Medicine scanning** — Photograph a pill strip, bottle or box to identify the medicine and get a plain-language explanation of what it is for, how to take it, common side effects and precautions (and can add it to the cabinet).
- [x] **Scan Archive** — Uploaded prescription and medicine photos are stored securely so past scans can be viewed again and checked against the medicines they created.
- [x] **Medicine cabinet** — Add, edit, pause or remove medicines, with dose times, amount per dose, instructions (e.g. after food), start and end dates and current stock count.
- [x] **Dose reminders** — Daily timeline of upcoming, due, taken and missed doses. Browser notifications fire when a dose is due; mark a dose taken or skipped in one tap; doses not logged within a grace window are automatically marked missed.
- [x] **Agentic caregiver assistant** — Chat assistant that knows the patient's profile and medicines, answers questions about them, and can act: add a medicine, set reminder times, log a dose, update stock.
- [x] **Shareable caregiver status link** — Each patient gets a private, revocable public link showing today's doses and recent adherence history as taken or missed, plus stock levels, without login.
- [x] **Refill nudges** — Stock decreases automatically each time a dose is logged as taken; days of supply left are estimated from the schedule; refill alerts appear on the dashboard and the caregiver status link when stock falls below a set threshold.
- [x] **Adherence overview** — 7-day adherence summary for each patient and medicine with taken-versus-missed breakdown.
- [x] **Caregiver Alerts** — Automatic messages when a dose is missed or stock is running low (scheduled check + notification), so caregivers are told without opening the status link; in-app alert feed.

Note: Caregiver Alerts push messages go to the project owner's Manus notifications (platform owner-notification channel). They run on the published site after the admin enables them in Settings. Every user sees all alerts in the in-app Alerts feed.

## Round 2 improvements (requested: "do it for all except the one needing api key")

- [x] **Reminders when the app is closed** — Installable on a phone home screen (web app manifest + service worker). Push notifications reach the device even when CareCycle is closed. Each reminder offers "Taken" and "Snooze 15 min"; snooze also works on in-app reminders. Missed-dose and low-stock caregiver alerts are also pushed to every caregiver's subscribed devices.
- [x] **Flexible schedules** — Besides daily at fixed times: every N days, chosen weekdays, tapering doses (dose amount changes from given dates), and "as needed" medicines with a daily limit (logged when taken, never counted as missed). Stock, days-of-supply and adherence respect the schedule type.
- [x] **Safety checks** — When medicines are scanned or added, CareCycle checks them against the person's allergies, conditions and other medicines and flags possible interactions or duplicates (with severity). Shown before scheduling a scanned prescription and in the cabinet, with a clear "informational only — confirm with a doctor or pharmacist" disclaimer.
- [x] **Multiple caregivers** — Family members share one person's profile via an invite link; each logs doses with their own login, and history shows who logged each dose. Owner can remove caregivers; caregivers can leave.
- [x] **Doctor visit report** — Printable/PDF-ready report: medicine list with schedules, 30-day adherence overall and per medicine, missed-dose patterns (time of day, weekday), recent missed doses, as-needed usage, and safety notes.
- [x] **Better refill handling** — "Refilled" button adds a whole pack (pack size) in one tap; projected run-out date and "refill by" date; refill nudge appears the chosen number of days ahead of running out.
- [x] **Multiple languages** — Per-person language. Medicine explanations, scan explanations and assistant replies use that language; the caregiver status link is translated and has a language switcher (English, Hindi, Bengali, Tamil, Telugu, Marathi, Spanish, French).
- [x] **Voice input for the assistant** — Tap the mic, speak ("I took my morning pills"), and the transcription is sent to the assistant, which acts on it.
- [x] **Caregiver acknowledgement** — On the shared status link, a missed dose has "I'm handling this" where a caregiver leaves their name and an optional note; the acknowledgement shows on the status link and in the app so others don't double up.

## Wellness and long-term memory (approved 2026-12-01)

- [x] **Personalized recommendations** — Add a Wellness tab with diet and suitable activity suggestions based on confirmed conditions, medicines, allergies, food preferences, mobility and clinician restrictions. Every suggestion explains why, cites reliable guidance and identifies clinician review where needed. Never infer a diagnosis from a drug or change treatment. Guided fallback is clearly distinguished from AI personalization; updated context flags stale plans.
- [x] **Editable patient memory** — Dated, sourced patient-specific memory persists across sessions, stays separate for each patient, and is editable/deletable. AI guesses are not stored as facts. Memory stays off public status links. Explicit consent controls use of memory/check-ins by the configured AI provider and assistant.
- [x] **Check-ins and feedback** — Caregivers can record and delete check-ins and rate suggestions helpful or unsuitable with an optional reason. Later suggestions use that feedback without claiming improved clinical outcomes. Clear-history controls remove wellness records and derived snapshots.
- [x] **Vercel delivery** — Implement/migrate on the `vercel` branch only, leave the Manus app untouched, run types/tests/build and patient-isolation checks against throwaway data, perform a read-only validation review, push to GitHub and confirm the production Vercel deployment.

Evidence: 21 tests pass, including patient isolation, consent, snapshot deletion/retirement, feedback, conservative catalog rules, mocked AI fallback, concurrent generation and medicine changes during provider ranking. Local TypeScript, frontend build and API bundling pass. Read-only implementation review completed; its snapshot invalidation, prompt separation and pending-action findings were corrected.

Production: implementation commit `d3acd0d` pushed to `origin/vercel`; Vercel deployment `dpl_4ygEKGETagMyeZZ8MKdJUZQWB4Gi` is READY and aliased to https://carecycle-iota.vercel.app. HTTP verification confirmed root/deep SPA routes, stylesheet and Wellness lazy bundle return 200, and unauthenticated `wellness.get` returns 401. Read-only database metadata confirmed five Wellness tables, both invalidation triggers and three applied migrations; no patient records were read. Vercel emitted nonblocking Express type diagnostics during API compilation but completed successfully; the live API responds. Health's only missing configuration is `AI_API_KEY`, so guided Wellness works while provider features require the owner's key. `main` and the original Manus worktree were not changed.
