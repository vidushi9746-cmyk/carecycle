# Deploying CareCycle to Vercel

This branch (`vercel`) runs CareCycle without any Manus services:

| Concern | Implementation |
|---|---|
| Sign-in | Email + password (scrypt hashes, JWT in an httpOnly cookie). The first account created becomes admin. |
| AI | Your own OpenAI or Gemini key through the OpenAI-compatible chat API (`AI_PROVIDER`, `AI_API_KEY`). |
| Database | Postgres (Neon) via `postgres-js` + Drizzle. |
| Files | Scan images/PDFs are stored in the `files` table (max 6 MB each) and served from `/api/files/*` to signed-in users. |
| Background checks | `GET /api/cron/sweep`, authorised with `Authorization: Bearer $CRON_SECRET` (Vercel Cron) or `?key=$CRON_SECRET` (external pinger). |
| Server | `api/index.ts` exports the Express app as one Vercel Function; the React app is static from `dist/public`. |

## Steps

1. Import the GitHub repo in Vercel and set the production branch to `vercel` (or deploy with the CLI).
2. Storage -> Create -> **Neon**, and connect it to the project. This adds `DATABASE_URL`.
3. Add env vars: `JWT_SECRET`, `CRON_SECRET`, `AI_PROVIDER`, `AI_API_KEY` (optional `AI_MODEL`).
4. Redeploy. The build runs `scripts/migrate.mjs`, which creates/updates the tables automatically (it skips if no database is connected yet).
5. Open `https://<app>.vercel.app/api/health` - it lists any missing setting under `missing`.

## Reminder frequency

Device reminders and missed-dose alerts are only as timely as the sweep:

- **Vercel Hobby**: cron jobs run at most once a day (`vercel.json` has a daily 08:00 UTC sweep).
- **Vercel Pro**: change the schedule in `vercel.json` to `*/5 * * * *` (or `* * * * *`).
- **Free alternative**: create a job on cron-job.org every 5 minutes calling
  `https://<app>.vercel.app/api/cron/sweep?key=<CRON_SECRET>`.

While the app is open, the browser also shows due-dose reminders on its own.

## Local development

```bash
cp .env.example .env   # fill in values; a local Postgres works (ssl is off for localhost)
pnpm install
pnpm db:migrate
pnpm dev               # http://localhost:3000
```
