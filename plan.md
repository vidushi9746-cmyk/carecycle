# CareCycle Wellness — approved implementation

Add patient-specific Wellness recommendations, editable long-term memory and check-ins on the existing `vercel` branch, and deploy to the existing Vercel project. Keep `main` and the Manus application unchanged.

## Implementation

The React Wellness tab uses new protected tRPC procedures. Postgres stores dated, sourced caregiver-entered memories with versions, wellness consent, check-ins, recommendation snapshots and feedback. Authorization reuses getPatientFor, restricting every read/write to an owner or member and the given patient; public share responses stay unchanged. Patient deletion cascades new wellness rows.

Suggestions and relevance explanations are selected from a small source-linked, conservative guidance catalog; the LLM may only rank eligible vetted suggestion IDs using patient context and cannot invent recommendation text or treatment, change doses, infer a diagnosis from medicine names or add supplements/intense exercise. Use current medicines, recorded conditions/allergies, structured memories, recent check-ins and previous feedback. Recommendations display provenance, rationale, review cautions and generation time. A context fingerprint flags older recommendations after relevant data changes. When no usable AI key is configured, explicitly label a source-based guided fallback, not AI personalization. Consent is required before sending wellness context to the configured AI provider; no provider training or ML model is being created.

Memories are entered/confirmed by caregivers, not silently extracted from model guesses. Owners/caregivers can edit and delete memories/check-ins and clear wellness history. The assistant receives the saved context only with consent; no tool autonomously writes wellness facts. Deleted facts must not be retained in plan snapshots (invalidate/remove derived plans). Preferences/feedback personalize later suggestions, not claimed medical outcomes.

## Design

Reuse Apothecary Ledger: cream paper, ink green, Fraunces headings, restrained labels and thin borders. Patient navigation gains Wellness. Use stacked sections for suggestions, What CareCycle remembers, and recent check-ins; clear edit forms and accessible confirmations for destructive actions. No decorative assets needed; reuse existing brand/icons. Explain limitations where suggestions appear, including clinician review and lack of clinical validation.

## Project structure

- shared/wellness.ts: shared validation, data types and evidence-backed suggestion catalog.
- drizzle/schema.ts and drizzle/0001_*.sql: new persistent tables and migration.
- server/wellness.ts: memory/check-in access, contextual fingerprint, guided/AI selection.
- server/wellnessRouter.ts: authenticated patient-scoped procedures.
- server/agent.ts: consented long-term context, separate from treatment tools.
- client/src/pages/patient/Wellness.tsx: recommendations, memory editor, consent, feedback and check-ins.
- client/src/pages/PatientPages.tsx and components/AppShell.tsx: routing/navigation.

Build/hosting remain Vercel static frontend plus Express function; migrations run in the existing Vercel build. Unit and local throwaway-Postgres integration checks must not touch real patient data. Production verification is read-only except migration deployment.

## Résumé upgrades — approved 2026-12-01

Implement the recommended next tranche: demo mode, AI evaluations and CI. Continue exclusively on `vercel`, preserving the original Manus application and production patient records. Existing Vercel hosting and independent provider configuration remain unchanged; never deploy sandbox credentials.

### Demo and design

Add a lazy public `/demo` page and Try demo entry points on the landing page. Reuse Apothecary Ledger components, cream paper, ink-green accents and existing logo; no new decorative imagery is needed. A guided, accessible walkthrough uses a fictional patient and sample prescription: simulated extraction, caregiver review, medicine scheduling, dose logging, caregiver-status preview, editable demo memory/check-ins and source-linked Wellness ideas. All demo state stays in browser memory, isolated from authenticated APIs and real database records. Prominent labels distinguish simulation from live AI and indicate that refresh/reset discards demo changes. Do not request real uploads or health information, create shared server demo accounts, or pretend to deliver notifications. Provide reset and navigation back to the real app.

### Evaluations

Add a reproducible, labeled synthetic dataset of at least 50 cases covering prescription text extraction, assistant tool choice/arguments, memory/prompt-injection boundaries and safe Wellness selection. Reuse production prompt/tool definitions where relevant. Offline checks and a simple extraction baseline run without a provider key. Optional live evaluation uses only the owner's explicit `AI_API_KEY`, never silently falls back to simulated results, never executes tools or changes a database, and distinguishes text extraction from actual OCR. Report task-specific results, failures and latency; report token usage and cost only when measurable and configured. Clearly mark unrun live model metrics rather than inventing scores. Preserve dataset provenance and the limits of synthetic nonclinical benchmarks.

### CI and project structure

Use native GitHub Actions on pushes/pull requests targeting `vercel`, with read-only repository permissions, bounded execution and no production secrets or auto-deployment credentials. CI installs the pinned pnpm version, starts isolated Postgres, applies migrations, runs type checks, all unit/integration and offline evaluation tests, and builds the frontend/API. Add complete API flows for caregiver invitations and prescription review/dose/status with mocked provider calls against the same isolated database safety guard. Update README with demo link, CI and evaluation commands, measured evidence and limitations. New files live in `client/src/pages/demo/` or `client/src/pages/Demo.tsx`, `eval/`, `scripts/`, `.github/workflows/` and focused `server/*.test.ts` files. Parent owns CI/docs and final deployment; frontend and evaluation work may proceed independently.

The complete scan-flow tests uncovered a pre-existing file-access gap: random scan-file URLs were served without caregiver authorization. Tighten the file route to require a valid session and current patient ownership/membership, return 401/404 for unauthorized access, and use no-store caching so revocation is effective. This is a focused privacy correction accompanying the new isolation tests, not a change to public status-link permissions.
