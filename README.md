# CareCycle — Agentic Caregiver AI

**Live app:** https://carecycle-iota.vercel.app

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

## Tech stack

React 19 + Vite + Tailwind, wouter, tRPC 11, Express, Drizzle ORM, Postgres (Neon), web-push.

## Branches

| Branch | Purpose |
|---|---|
| `vercel` | **Production on Vercel.** Email/password sign-in, Neon Postgres, files stored in the database, your own OpenAI or Gemini key, cron-based background checks. |
| `main` | Original version built for Manus hosting (Manus login, storage and LLM). It does not run on Vercel. |

## Deploying to Vercel

The Vercel project must use the **`vercel`** branch as its Production Branch, with the framework preset set to **Other**. `vercel.json` provides the build command, output directory, API rewrites and cron.

1. Import this repo in Vercel and set **Settings → Git → Production Branch** to `vercel`.
2. **Storage → Create → Neon** and connect it to the project (adds `DATABASE_URL`).
3. Add the environment variables below, then redeploy. Database tables are created automatically during each build (`scripts/migrate.mjs`).
4. Open `/api/health`. It returns `"status":"ok"`, or lists any missing setting under `missing`.

The first account created becomes the admin.

### Environment variables

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection string (set automatically by the Neon integration; `POSTGRES_URL` also works). |
| `JWT_SECRET` | yes | Long random string used to sign session cookies (`openssl rand -hex 32`). |
| `CRON_SECRET` | yes | Long random string that protects `/api/cron/sweep`. |
| `AI_PROVIDER` | yes | `openai` or `gemini`. |
| `AI_API_KEY` | yes | API key for the chosen provider. Scanning, the assistant, explanations and voice input need it. |
| `AI_MODEL` | no | Defaults to `gpt-4.1-mini` (OpenAI) or `gemini-2.5-flash` (Gemini). |
| `AI_TRANSCRIBE_MODEL` | no | Defaults to `gpt-4o-mini-transcribe` (OpenAI). |
| `AI_BASE_URL` | no | Override the OpenAI-compatible endpoint. |

### Background checks and reminders

Missed-dose alerts, refill nudges and device push reminders are produced by `GET /api/cron/sweep`, authorised with `Authorization: Bearer $CRON_SECRET` (Vercel Cron does this automatically) or `?key=$CRON_SECRET`.

- **Vercel Hobby**: cron runs at most once a day (`vercel.json` schedules 08:00 UTC).
- **Vercel Pro**: change the schedule in `vercel.json` to `*/5 * * * *`.
- **Free alternative**: a [cron-job.org](https://cron-job.org) job every 5 minutes calling `https://<your-app>.vercel.app/api/cron/sweep?key=<CRON_SECRET>`.

While the app is open, the browser also shows due-dose reminders by itself.

## Local development

```bash
cp .env.example .env    # fill in values; a local Postgres works (SSL is off for localhost)
pnpm install
pnpm db:migrate
pnpm dev                # http://localhost:3000
```

Other scripts: `pnpm check` (types), `pnpm test` (unit tests), `pnpm build` (frontend build), `pnpm db:generate` (new migration after schema changes).

More deployment detail: [DEPLOY-VERCEL.md](https://github.com/vidushi9746-cmyk/carecycle/blob/vercel/DEPLOY-VERCEL.md).
