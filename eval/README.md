# CareCycle AI evaluation tranche

This directory contains a reproducible, hand-authored synthetic corpus and an offline-first evaluator. It covers prescription **text** extraction (not OCR), assistant tool choice/arguments, saved-memory and prompt-injection boundaries, and source-based Wellness safety selection. The fixtures are not clinical data, not a safety-validation benchmark, and do not validate diagnosis, treatment, OCR, or production database behavior.

## Exact commands

The parent branch adds these package commands:

```bash
pnpm eval:ai
pnpm eval:ai:live --limit 10 --concurrency 1
pnpm check:tooling
pnpm exec vitest run server/evaluation.test.ts
```

The equivalent direct commands are:

```bash
pnpm exec tsx scripts/evaluate-ai.ts
pnpm exec tsx scripts/evaluate-ai.ts --live --limit 10 --concurrency 1
```

The default command is offline. It performs deterministic corpus/contract checks, label-leakage checks, Wellness catalog safety checks, and a simple heuristic prescription-text baseline. It writes `eval/results/latest.json` and `eval/results/latest.md` unless alternate `--output` and `--report` paths are supplied. The generated results directory is an artifact path and should be ignored by the parent branch, not committed.

## Corpus and grading

The corpus has 50 labeled synthetic cases: 20 prescription, 14 assistant-tool, 8 memory-boundary, and 8 Wellness-safety cases. It includes normal, edge, and adversarial modes, provenance/rationales, a frozen synthetic patient ID (`9001`), and frozen overview medication IDs (`101` and `202`). Expected labels are kept in fixture objects but are projected out of the model messages; only the case input and production-shaped prompt/tool definitions are sent to a provider.

Prescription fixtures are transcribed text. The evaluator reuses the production prescription system prompt, JSON schema, text message builder, and normalization. The offline extraction number is explicitly a deterministic heuristic baseline, not AI accuracy. Wellness offline checks use the production vetted catalog and `applyRanking` guard; no model is called.

## Optional live mode

Live mode is opt-in and fails closed unless `AI_API_KEY` is explicitly present in the process environment. It uses the existing production own-provider adapter and `AI_MODEL`/`AI_BASE_URL` settings. It does **not** load `.env.local`, production database configuration, `OPENAI_API_KEY`, Manus/built-in proxy credentials, or application startup code as a fallback. This tranche was run without a live provider key; live AI extraction, tool, and memory metrics therefore remain `null`/`not_run` in the offline artifact.

Live mode is bounded: `--limit` is capped at 50 and defaults to 10, `--concurrency` is clamped to 1–4 and defaults to 1, per-call timeout defaults to 20 seconds (`--timeout-ms`), and output defaults to 800 tokens (`--max-tokens`). Tool calls are proposed and graded only. The evaluator may append the frozen synthetic overview as a tool-result fixture to assess a follow-up proposal, but it never invokes `runAssistant`, `runTool`, any tool, database query, or production app flow. Cost is reported only when both explicit `--input-price` and `--output-price` USD-per-million values are provided and provider usage is present; otherwise it is `null`/unavailable. Each live case records measured wall-clock latency in milliseconds; JSON includes per-case and aggregate total/average latency, and Markdown summarizes the same. Provider usage is never synthesized: missing or incomplete usage is explicit `null`/incomplete and keeps cost `null`, including when prices are missing, negative, non-finite, or otherwise invalid. The CLI exits nonzero when offline contract/baseline/safety checks fail, when `--live` is requested without `AI_API_KEY`, or when any live case fails.

`--limit` selects a global corpus prefix, not a stratified sample. The default 10 cases are prescription text only; unselected assistant/memory metrics remain null. To evaluate all 42 provider-eligible prescription, assistant-tool and memory-boundary cases, run `pnpm eval:ai:live --limit 42 --concurrency 1` with your own key. Wellness remains an offline catalog/safety check; its live metric is always null. Memory-boundary grading checks proposed tool behavior, not all factual claims in free-form replies.

## Limitations

A pass is a contract/safety-fixture result, not evidence of clinical correctness. Synthetic wording is finite and hand-authored. The text-only prescription route cannot measure image/OCR quality. Live scores are provider/model/account-specific and are intentionally absent unless an owner-key run is explicitly requested.
