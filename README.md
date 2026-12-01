# CareCycle — Agentic Caregiver AI

**Live app:** https://carecycle-iota.vercel.app
**Try the fictional demo:** https://carecycle-iota.vercel.app/demo

[![CareCycle CI](https://github.com/vidushi9746-cmyk/carecycle/actions/workflows/ci.yml/badge.svg?branch=vercel)](https://github.com/vidushi9746-cmyk/carecycle/actions/workflows/ci.yml)

CareCycle helps a caregiver run someone else's medicines. It reads prescriptions and pill strips, explains each medicine in plain language, reminds every dose, shares a live taken-or-missed status link with the family, and nudges refills before stock runs out.

## Features

- **Prescription scanning**: photograph a prescription (even shorthand like `1-0-1` or `BD`) and get each medicine, dose, timing and duration, ready to schedule in one tap.
- **Medicine scanning**: point the camera at a strip, bottle or box to see what it is for, how to take it, side effects and allergy conflicts.
- **Dose reminders**: daily dosing card, device push notifications with snooze, flexible schedules (daily, every N days, weekly, as needed). Doses not logged in time are marked missed.
- **Agentic assistant**: "Mum just took her evening pills", "Move the thyroid tablet to 7 am", "We picked up 30 more". It answers questions and makes the changes, by text or voice.
- **Shareable status link**: a private link showing each dose as taken or missed plus remaining stock. No account needed, and it can be turned off at any time. Viewers can acknowledge alerts.
- **Refill nudges**: stock is tracked per dose and an alert fires before a medicine runs out.
- **Safety checks**: interaction and allergy checks across the whole medicine list.
- **Multiple caregivers**: invite family members or a nurse to the same patient.
- **Doctor report**: printable adherence and medication summary.
- **8 languages** and an installable PWA.
- **Wellness recommendations**: source-linked diet, activity and routine suggestions using confirmed profile details, the reviewed medicine cabinet and caregiver-entered history. Each card explains relevance and review cautions; outdated recommendations are hidden.
- **Long-term patient memory**: editable, dated preferences, mobility notes, clinician instructions (reported, not verified) and goals, plus check-ins and helpful/unsuitable feedback. These records stay private to authenticated caregivers and off public status links.

## Tech stack

React 19 + Vite + Tailwind, wouter, tRPC 11, Express, Drizzle ORM, Postgres (Neon), web-push.

## Branches

| Branch   | Purpose                                                                                                                                                     |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vercel` | **Production on Vercel.** Email/password sign-in, Neon Postgres, files stored in the database, your own OpenAI or Gemini key, cron-based background checks. |
| `main`   | Original version built for Manus hosting (Manus login, storage and LLM). It does not run on Vercel.                                                         |

## Deploying to Vercel

The Vercel project must use the **`vercel`** branch as its Production Branch, with the framework preset set to **Other**. `vercel.json` provides the build command, output directory, API rewrites and cron.

1. Import this repo in Vercel and set **Settings → Git → Production Branch** to `vercel`.
2. **Storage → Create → Neon** and connect it to the project (adds `DATABASE_URL`).
3. Add the environment variables below, then redeploy. Database tables are created automatically during each build (`scripts/migrate.mjs`).
4. Open `/api/health`. It returns `"status":"ok"`, or lists any missing setting under `missing`.

The first account created becomes the admin.

### Environment variables

| Variable              | Required | Description                                                                                        |
| --------------------- | -------- | -------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`        | yes      | Postgres connection string (set automatically by the Neon integration; `POSTGRES_URL` also works). |
| `JWT_SECRET`          | yes      | Long random string used to sign session cookies (`openssl rand -hex 32`).                          |
| `CRON_SECRET`         | yes      | Long random string that protects `/api/cron/sweep`.                                                |
| `AI_PROVIDER`         | yes      | `openai` or `gemini`.                                                                              |
| `AI_API_KEY`          | yes      | API key for the chosen provider. Scanning, the assistant, explanations and voice input need it.    |
| `AI_MODEL`            | no       | Defaults to `gpt-4.1-mini` (OpenAI) or `gemini-2.5-flash` (Gemini).                                |
| `AI_TRANSCRIBE_MODEL` | no       | Defaults to `gpt-4o-mini-transcribe` (OpenAI).                                                     |
| `AI_BASE_URL`         | no       | Override the OpenAI-compatible endpoint.                                                           |

### Background checks and reminders

Missed-dose alerts, refill nudges and device push reminders are produced by `GET /api/cron/sweep`, authorised with `Authorization: Bearer $CRON_SECRET` (Vercel Cron does this automatically) or `?key=$CRON_SECRET`.

- **Vercel Hobby**: cron runs at most once a day (`vercel.json` schedules 08:00 UTC).
- **Vercel Pro**: change the schedule in `vercel.json` to `*/5 * * * *`.
- **Free alternative**: a [cron-job.org](https://cron-job.org) job every 5 minutes calling `https://<your-app>.vercel.app/api/cron/sweep?key=<CRON_SECRET>`.

While the app is open, the browser also shows due-dose reminders by itself.

## Wellness and memory

Open a patient and choose **Wellness**. Add preferences, mobility limits and clinician instructions under **What CareCycle remembers**. Record a check-in, enable personalization consent with the person's permission, and choose **Generate recommendations**.

Without `AI_API_KEY`, guided mode uses a curated NHS/FDA/NIDDK catalog with conservative safety rules. With a configured key, the AI ranks eligible cards using the recorded context and feedback; it cannot invent recommendation text or change treatment. The assistant also receives consented saved memory beyond its recent chat window. Source cards are currently in English.

This is contextual personalization, **not a trained or clinically validated ML model**. Do not infer diagnoses from prescriptions, change medication doses, add supplements or override clinician restrictions. Check-ins are not emergency/symptom monitoring. Memory can be edited/deleted and wellness history cleared; deleting wellness history does not delete medicines or existing chat. Turning consent off stops new use of saved wellness context, not data already sent to a provider.

Editing/deleting memories, deleting check-ins, changing relevant patient or medication details, or turning consent off removes saved recommendation plans and their feedback so old facts do not remain in those snapshots. Generate fresh recommendations after changes. Routine stock updates do not invalidate plans. When a new plan replaces an old one, its personalized text is retired while preference feedback is retained.

## Demo without an account or AI key

Choose **Try the demo** on the homepage or open `/demo`. A fictional patient walkthrough demonstrates simulated prescription extraction, caregiver review, scheduling, dose status/stock changes, a caregiver-status preview and editable Wellness memory/check-ins. All demo state is browser memory only: refresh or Reset demo discards it. It never creates real patients, uploads files, sends notifications or exposes actual caregiver links. Extraction and assistant responses are explicitly simulated. Do not enter real health information.

## Engineering checks and AI evaluations

Native [GitHub Actions](https://github.com/vidushi9746-cmyk/carecycle/actions/workflows/ci.yml) runs on pushes and pull requests targeting `vercel`. It installs locked dependencies, applies migrations to a fresh local PostgreSQL service, runs application/tooling types and unit/API-flow tests, executes the offline synthetic evaluation suite, and builds the frontend/API. The workflow uses read-only repository permissions and no production credentials; it does not automatically run paid AI evaluations or deploy the site. See [CI isolation](docs/ci-design.md).

```bash
pnpm check
pnpm check:tooling
pnpm eval:ai                  # offline contracts/safety + simple extraction baseline
pnpm build
pnpm build:api
```

For database-backed tests, first migrate a disposable local database named `carecycle_wellness_test`, then run `pnpm test` with `WELLNESS_TEST_DATABASE_URL` and `CARECYCLE_TEST_DATABASE_URL` pointing to it. The integration suites reject non-loopback hosts or a different database name. HTTP flow tests cover session authentication, caregiver invitations/removal, mocked prescription extraction followed by manual review, dose/stock updates and private-file/public-link access. Without these environment variables, database integration suites are skipped rather than pointed at production.

The labeled [evaluation corpus and instructions](eval/README.md) contains **50 synthetic cases**: 20 prescription **text** extraction, 14 proposed assistant tools/arguments, 8 memory-boundary and 8 Wellness-safety cases. Offline results are not model accuracy. Optional `pnpm eval:ai:live` requires your explicit `AI_API_KEY`, uses only synthetic inputs, never executes tools or database mutations, and reports genuine model outputs separately. It is not an OCR benchmark or clinical validation. Live AI scores remain unmeasured until a provider-key run is performed. Generated reports are ignored by Git and retained as short-lived CI artifacts.

Verification on 2026-12-01 passed **44 tests in [GitHub CI](https://github.com/vidushi9746-cmyk/carecycle/actions/runs/46711354713)**, both type checks, frontend/API builds and offline corpus checks. The hand-authored 20-case prescription baseline matched 20/20 cases and 100% of its four scored fields; the eight Wellness catalog fixtures passed. These are deterministic synthetic checks, not measured AI accuracy or clinical outcomes. The demo is deployed and its route, lazy bundle, stylesheet and protected API boundaries were verified over HTTP. Live model scores, provider latency, token usage and cost remain `not_run`/`null` until an owner-key run.

## Local development

```bash
cp .env.example .env    # fill in values; a local Postgres works (SSL is off for localhost)
pnpm install
pnpm db:migrate
pnpm dev                # http://localhost:3000
```

Other scripts: `pnpm check` (types), `pnpm test` (unit tests), `pnpm build` (frontend build), `pnpm db:generate` (new migration after schema changes).

More deployment detail: [DEPLOY-VERCEL.md](DEPLOY-VERCEL.md).
