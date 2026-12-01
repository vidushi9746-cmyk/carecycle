# CareCycle CI isolation

GitHub Actions validates pushes and pull requests targeting `vercel`. The workflow grants only `contents: read`, uses a fresh PostgreSQL 16 service, and never receives production database, provider or deployment secrets. It runs locked dependency installation, migrations, types, unit/API-flow tests, offline evaluation checks and frontend/API builds. It does not publish the site or run live model benchmarks.

API integration tests use real local HTTP/session cookies with fictional accounts, mock provider calls, and enforce both loopback hostname and the exact `carecycle_wellness_test` database name before importing the app. Fixtures clean only their own IDs/keys. Offline synthetic evaluation reports are uploaded as short-lived CI artifacts; generated reports are ignored by Git.

Scan files require a signed-in user who owns or is an active caregiver for the patient in the stored key. Public status links do not authorize file access. Removing caregiver membership revokes API/file access; file responses are not cached for later access.

Configuration references:

- [GitHub: PostgreSQL service containers](https://docs.github.com/actions/guides/creating-postgresql-service-containers) — runner-based jobs connect via localhost with explicit port mapping and readiness checks.
- [GitHub: Workflow syntax](https://docs.github.com/enterprise-cloud@latest/actions/reference/workflows-and-actions/workflow-syntax) — branch filters, workflow permissions and concurrency.
