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
