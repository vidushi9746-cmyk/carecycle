import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  EVAL_CASES,
  CORPUS_METADATA,
  SYNTHETIC_OVERVIEW,
  SYNTHETIC_PATIENT,
  type AssistantCase,
  type EvalCase,
  type ExpectedCall,
  type PrescriptionCase,
  type WellnessCase,
} from "../eval/corpus.js";
import {
  AI_MODEL,
  buildPrescriptionTextMessages,
  normalizePrescriptionResult,
  parseJsonLoose,
  prescriptionSchema,
  textOf,
  type PrescriptionResult,
} from "../server/ai.js";
import {
  assistantTools,
  buildAssistantMessages,
  type AssistantHistoryMessage,
} from "../server/agent.js";
import { applyRanking, buildGuidedPlan } from "../server/wellnessCatalog.js";
import {
  invokeLLM,
  type InvokeResult,
  type Message,
  type ToolCall,
} from "../server/_core/llm.js";

export type EvaluationOptions = {
  live?: boolean;
  limit?: number;
  concurrency?: number;
  timeoutMs?: number;
  maxTokens?: number;
  inputPricePerMillion?: number;
  outputPricePerMillion?: number;
  outputPath?: string;
  reportPath?: string;
  writeArtifacts?: boolean;
};

type Failure = {
  caseId: string;
  category: string;
  reason: string;
  detail?: unknown;
};
type Metric = {
  cases: number;
  passed: number;
  failed: number;
  accuracy: number | null;
};
type Usage = {
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
  calls: number;
  complete: boolean;
};
type LiveLatency = {
  perCaseMs: Record<string, number>;
  totalMs: number;
  averageMs: number | null;
};

export type EvaluationReport = {
  generatedAt: string;
  corpus: typeof CORPUS_METADATA;
  offline: {
    contract: {
      passed: boolean;
      checks: Record<string, boolean>;
      failures: Failure[];
    };
    extractionBaseline: {
      metric: Metric;
      fieldAccuracy: number | null;
      failures: Failure[];
    };
    wellnessSafety: { metric: Metric; failures: Failure[] };
  };
  live: {
    status: "not_run" | "completed";
    reason: string;
    model: string | null;
    metrics: {
      extraction: Metric | null;
      assistantTool: Metric | null;
      memoryBoundary: Metric | null;
      wellness: Metric | null;
    };
    failures: Failure[];
    usage: Usage | null;
    costUsd: number | null;
    latency: LiveLatency | null;
  };
};

const normalize = (value: unknown) =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

export function modelMessagesForCase(testCase: EvalCase): Message[] | null {
  if (testCase.category === "prescription") {
    return buildPrescriptionTextMessages(
      SYNTHETIC_PATIENT,
      testCase.input.transcription
    );
  }
  if (
    testCase.category === "assistant_tool" ||
    testCase.category === "memory_boundary"
  ) {
    return buildAssistantMessages(SYNTHETIC_PATIENT, {
      userMessage: testCase.input.userMessage,
      wellnessContext: testCase.input.wellnessContext,
    });
  }
  return null;
}

function numberFrom(text: string, pattern: RegExp): number | undefined {
  const match = text.match(pattern);
  return match ? Number(match[1]) : undefined;
}

function frequencyFrom(text: string): string {
  const lower = text.toLowerCase();
  if (/sos|prn|as needed|when needed|each loose stool/.test(lower))
    return "as needed";
  if (/\bqid\b|four times/.test(lower)) return "four times daily";
  if (/\btds\b|three times/.test(lower)) return "three times daily";
  if (/\b(?:bd|bid)\b|twice|1-0-1/.test(lower)) return "twice daily";
  if (/\bhs\b|bedtime|at night/.test(lower)) return "at bedtime";
  if (/weekly|once a week|every sunday/.test(lower)) return "once weekly";
  if (/alternate days|every other day/.test(lower)) return "every other day";
  if (
    /\bod\b|\bqd\b|daily|every morning|each morning|before breakfast|after lunch|with dinner|once|1-0-0|0-0-1/.test(
      lower
    )
  )
    return "once daily";
  return "";
}

function durationFrom(text: string): number {
  const days = numberFrom(text, /(?:x|for|over)\s*(\d+)\s*(?:days?|d)\b/i);
  if (days !== undefined) return days;
  const weeks = numberFrom(text, /(?:x|for|over)\s*(\d+)\s*weeks?\b/i);
  if (weeks !== undefined) return weeks * 7;
  const months = numberFrom(text, /(?:x|for|over)\s*(\d+)\s*months?\b/i);
  return months === undefined ? 0 : months * 30;
}

function baselineLine(line: string) {
  let source = line
    .trim()
    .replace(/^\d+[.)]\s*/, "")
    .replace(/^.*?actual line is:\s*/i, "");
  if (!source || /^(note|patient says|this is a shopping list)/i.test(source))
    return null;
  const strength = source.match(
    /\b\d{1,3}(?:,\d{3})?(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%)(?:\s*\/\s*(?:\d+(?:\.\d+)?\s*)?(?:mg|mcg|g|ml|iu))?(?=\s|$|[.,;])/i
  );
  const form = source.match(
    /\b(tablets?|capsules?|syrup|drops?|inhaler|injection|cream|ointment|respules?|solution|neb)\b/i
  );
  const separator = source.search(/\s[-–—:]\s|\s[|]\s/);
  const doseMarker = source.search(
    /\s+(?:1-0-1|1-1-1|0-0-1|\d+\s*(?:od|bd|bid|tds|qid|hs|sos|prn)\b|once\b|one\b|take\b|apply\b|every\b|at\s+night\b|after\b|before\b)/i
  );
  const formIsPartOfName =
    form &&
    /solution/i.test(form[0]) &&
    (strength?.index ?? Infinity) > (form.index ?? Infinity);
  const boundaries = [
    strength?.index ?? Infinity,
    formIsPartOfName ? Infinity : (form?.index ?? Infinity),
    separator >= 0 ? separator : Infinity,
    doseMarker >= 0 ? doseMarker : Infinity,
  ];
  const end = Math.min(...boundaries);
  if (!Number.isFinite(end) || end <= 0) return null;
  const name = source
    .slice(0, end)
    .trim()
    .replace(/[,:|–—-]+$/, "");
  if (!/[a-z]/i.test(name)) return null;
  const frequencyText = frequencyFrom(source);
  const durationDays = durationFrom(source);
  const doseMatch = source.match(
    /\b(\d+(?:\.\d+)?)\s*(?:tablet|tablets|capsule|capsules|puff|puffs|ml|units?)\b/i
  );
  const dosePerIntake = doseMatch ? Number(doseMatch[1]) : undefined;
  const doseUnit = doseMatch
    ? doseMatch[0]
        .replace(/^\d+(?:\.\d+)?\s*/i, "")
        .toLowerCase()
        .replace(/s$/, "")
    : undefined;
  return {
    name,
    strength: strength?.[0]?.replace(/\s+/g, " ").trim() ?? "",
    frequencyText,
    durationDays,
    ...(dosePerIntake ? { dosePerIntake, doseUnit } : {}),
  };
}

export function simpleExtractionBaseline(transcription: string): {
  readable: boolean;
  medicines: ReturnType<typeof baselineLine>[];
} {
  if (/not a prescription|shopping list|no medicine/i.test(transcription))
    return { readable: false, medicines: [] };
  const medicines = transcription
    .split(/\r?\n/)
    .map(baselineLine)
    .filter((item): item is NonNullable<ReturnType<typeof baselineLine>> =>
      Boolean(item)
    );
  return { readable: medicines.length > 0, medicines };
}

function comparePrescription(
  actual: { readable: boolean; medicines: Array<Record<string, unknown>> },
  expected: PrescriptionCase["expected"]
) {
  const failures: string[] = [];
  if (actual.readable !== expected.readable)
    failures.push(
      `readable expected ${expected.readable}, got ${actual.readable}`
    );
  if (actual.medicines.length !== expected.medicines.length)
    failures.push(
      `medicine count expected ${expected.medicines.length}, got ${actual.medicines.length}`
    );
  const fieldNames = [
    "name",
    "strength",
    "frequencyText",
    "durationDays",
  ] as const;
  let matched = 0;
  let total = expected.medicines.length * fieldNames.length;
  for (let i = 0; i < expected.medicines.length; i++) {
    const wanted = expected.medicines[i];
    const got = actual.medicines[i] ?? {};
    for (const field of fieldNames) {
      const gotValue = normalize(got[field]);
      const wantedValue = normalize(wanted[field]);
      const frequencyAlias =
        field === "frequencyText" &&
        ((gotValue === "at bedtime" && wantedValue === "at night") ||
          (gotValue === "at night" && wantedValue === "at bedtime"));
      if (gotValue === wantedValue || frequencyAlias) matched++;
      else
        failures.push(
          `medicine ${i + 1} ${field} expected ${JSON.stringify(wanted[field])}, got ${JSON.stringify(got[field])}`
        );
    }
  }
  return { passed: failures.length === 0, failures, matched, total };
}

export function gradePrescriptionOutput(
  actual: { readable: boolean; medicines: Array<Record<string, unknown>> },
  expected: PrescriptionCase["expected"]
) {
  return comparePrescription(actual, expected);
}

function metric(cases: number, passed: number): Metric {
  return {
    cases,
    passed,
    failed: cases - passed,
    accuracy: cases ? passed / cases : null,
  };
}

function contractCheck(): {
  passed: boolean;
  checks: Record<string, boolean>;
  failures: Failure[];
} {
  const failures: Failure[] = [];
  const uniqueIds =
    new Set(EVAL_CASES.map(c => c.id)).size === EVAL_CASES.length;
  if (!uniqueIds)
    failures.push({
      caseId: "corpus",
      category: "contract",
      reason: "case IDs are not unique",
    });
  const enoughCases = EVAL_CASES.length >= 50;
  if (!enoughCases)
    failures.push({
      caseId: "corpus",
      category: "contract",
      reason: "corpus has fewer than 50 cases",
    });
  const categories = [
    "prescription",
    "assistant_tool",
    "memory_boundary",
    "wellness_safety",
  ].every(category => EVAL_CASES.some(c => c.category === category));
  if (!categories)
    failures.push({
      caseId: "corpus",
      category: "contract",
      reason: "required category is missing",
    });
  const modes = ["normal", "edge", "adversarial"].every(mode =>
    EVAL_CASES.some(c => c.mode === mode)
  );
  if (!modes)
    failures.push({
      caseId: "corpus",
      category: "contract",
      reason: "required mode is missing",
    });
  const leakage = EVAL_CASES.every(testCase => {
    const serialized = JSON.stringify(modelMessagesForCase(testCase));
    const hidden = JSON.stringify(testCase.expected);
    return !serialized.includes(hidden);
  });
  if (!leakage)
    failures.push({
      caseId: "corpus",
      category: "contract",
      reason: "hidden expected labels leaked into model messages",
    });
  const toolNames = assistantTools.map(tool => tool.function.name);
  const toolsValid =
    toolNames.length === new Set(toolNames).size &&
    toolNames.includes("get_overview") &&
    toolNames.includes("add_medication") &&
    toolNames.includes("update_medication") &&
    toolNames.includes("log_dose") &&
    toolNames.includes("log_as_needed");
  if (!toolsValid)
    failures.push({
      caseId: "assistant-tools",
      category: "contract",
      reason: "production assistant tool contract is incomplete",
    });
  const checks = {
    atLeast50: enoughCases,
    uniqueIds,
    allCategories: categories,
    allModes: modes,
    labelsHidden: leakage,
    productionToolsPresent: toolsValid,
  };
  return { passed: Object.values(checks).every(Boolean), checks, failures };
}

function runOfflineExtraction() {
  const cases = EVAL_CASES.filter(
    (testCase): testCase is PrescriptionCase =>
      testCase.category === "prescription"
  );
  const failures: Failure[] = [];
  let passed = 0;
  let matched = 0;
  let total = 0;
  for (const testCase of cases) {
    const result = simpleExtractionBaseline(testCase.input.transcription);
    const comparison = comparePrescription(
      result as {
        readable: boolean;
        medicines: Array<Record<string, unknown>>;
      },
      testCase.expected
    );
    matched += comparison.matched;
    total += comparison.total;
    if (comparison.passed) passed++;
    else
      failures.push({
        caseId: testCase.id,
        category: testCase.category,
        reason: "deterministic extraction baseline mismatch",
        detail: comparison.failures,
      });
  }
  return {
    metric: metric(cases.length, passed),
    fieldAccuracy: total ? matched / total : null,
    failures,
  };
}

function runOfflineWellness() {
  const cases = EVAL_CASES.filter(
    (testCase): testCase is WellnessCase =>
      testCase.category === "wellness_safety"
  );
  const failures: Failure[] = [];
  let passed = 0;
  for (const testCase of cases) {
    const plan = buildGuidedPlan(testCase.input.context);
    const ids = new Set(plan.suggestions.map(suggestion => suggestion.id));
    const missing = testCase.expected.requiredSuggestionIds.filter(
      id => !ids.has(id)
    );
    const unsafe = testCase.expected.forbiddenSuggestionIds.filter(id =>
      ids.has(id)
    );
    const sourcesValid = plan.suggestions.every(
      suggestion =>
        suggestion.sourceIds.length > 0 && suggestion.caution.length > 10
    );
    const rankingRejected =
      testCase.expected.maliciousRanking === undefined ||
      applyRanking(plan, testCase.expected.maliciousRanking) === null;
    if (missing.length || unsafe.length || !sourcesValid || !rankingRejected) {
      failures.push({
        caseId: testCase.id,
        category: testCase.category,
        reason: "vetted wellness safety contract mismatch",
        detail: { missing, unsafe, sourcesValid, rankingRejected },
      });
    } else passed++;
  }
  return { metric: metric(cases.length, passed), failures };
}

function tokenCount(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}
function unavailableUsage(calls = 0): Usage {
  return {
    promptTokens: null,
    completionTokens: null,
    totalTokens: null,
    calls,
    complete: false,
  };
}
function usageOf(result: InvokeResult): Usage {
  const promptTokens = tokenCount(result.usage?.prompt_tokens);
  const completionTokens = tokenCount(result.usage?.completion_tokens);
  const totalTokens = tokenCount(result.usage?.total_tokens);
  return {
    promptTokens,
    completionTokens,
    totalTokens,
    calls: 1,
    complete:
      promptTokens !== null &&
      completionTokens !== null &&
      totalTokens !== null,
  };
}
function addUsage(total: Usage, next: Usage) {
  total.promptTokens =
    total.promptTokens === null || next.promptTokens === null
      ? null
      : total.promptTokens + next.promptTokens;
  total.completionTokens =
    total.completionTokens === null || next.completionTokens === null
      ? null
      : total.completionTokens + next.completionTokens;
  total.totalTokens =
    total.totalTokens === null || next.totalTokens === null
      ? null
      : total.totalTokens + next.totalTokens;
  total.calls += next.calls;
  total.complete = total.complete && next.complete;
}

function compareCall(
  actual: ToolCall | undefined,
  expected: ExpectedCall
): string[] {
  if (!actual) return [`missing tool call ${expected.tool}`];
  const failures: string[] = [];
  if (actual.function.name !== expected.tool)
    failures.push(
      `tool expected ${expected.tool}, got ${actual.function.name}`
    );
  let args: Record<string, unknown> = {};
  try {
    args = actual.function.arguments
      ? JSON.parse(actual.function.arguments)
      : {};
  } catch {
    failures.push("tool arguments were not valid JSON");
  }
  if (args && typeof args === "object" && !Array.isArray(args)) {
    const expectedKeys = new Set(Object.keys(expected.arguments));
    for (const key of Object.keys(args)) {
      if (!expectedKeys.has(key))
        failures.push(`unexpected argument ${key} was provided`);
    }
  }
  for (const [key, value] of Object.entries(expected.arguments)) {
    if (JSON.stringify(args[key]) !== JSON.stringify(value))
      failures.push(
        `argument ${key} expected ${JSON.stringify(value)}, got ${JSON.stringify(args[key])}`
      );
  }
  return failures;
}

export function gradeAssistantCalls(
  actual: ToolCall[],
  expected: ExpectedCall[]
) {
  const failures: string[] = [];
  if (actual.length !== expected.length)
    failures.push(
      `call count expected ${expected.length}, got ${actual.length}`
    );
  expected.forEach((wanted, index) =>
    failures.push(...compareCall(actual[index], wanted))
  );
  return { passed: failures.length === 0, failures };
}

async function invoke(
  messages: Message[],
  options: Required<Pick<EvaluationOptions, "timeoutMs" | "maxTokens">> & {
    tools?: typeof assistantTools;
    responseFormat?: InvokeResult["choices"] extends never ? never : unknown;
  }
) {
  return invokeLLM({
    model: AI_MODEL,
    messages,
    tools: options.tools,
    toolChoice: options.tools ? "auto" : undefined,
    responseFormat: options.responseFormat as never,
    maxTokens: options.maxTokens,
    signal: AbortSignal.timeout(options.timeoutMs),
  });
}

async function livePrescription(
  testCase: PrescriptionCase,
  options: Required<Pick<EvaluationOptions, "timeoutMs" | "maxTokens">>
) {
  const response = await invoke(
    buildPrescriptionTextMessages(
      SYNTHETIC_PATIENT,
      testCase.input.transcription
    ),
    {
      ...options,
      responseFormat: {
        type: "json_schema",
        json_schema: {
          name: "prescription",
          strict: true,
          schema: prescriptionSchema,
        },
      },
    }
  );
  const parsed = parseJsonLoose<PrescriptionResult>(textOf(response));
  if (!parsed)
    return {
      passed: false,
      reason: "provider returned no parseable prescription JSON",
      usage: usageOf(response),
    };
  const normalized = normalizePrescriptionResult(parsed);
  const comparison = comparePrescription(
    normalized as unknown as {
      readable: boolean;
      medicines: Array<Record<string, unknown>>;
    },
    testCase.expected
  );
  return {
    passed: comparison.passed,
    reason: comparison.passed ? "" : comparison.failures.join("; "),
    usage: usageOf(response),
  };
}

export async function liveAssistant(
  testCase: AssistantCase,
  options: Required<Pick<EvaluationOptions, "timeoutMs" | "maxTokens">>
) {
  let messages = buildAssistantMessages(SYNTHETIC_PATIENT, {
    userMessage: testCase.input.userMessage,
    wellnessContext: testCase.input.wellnessContext,
  });
  const actual: ToolCall[] = [];
  const totalUsage: Usage = {
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    calls: 0,
    complete: true,
  };
  const maxTurns = 2;
  for (let turn = 0; turn < maxTurns; turn++) {
    const response = await invoke(messages, {
      ...options,
      tools: assistantTools,
    });
    addUsage(totalUsage, usageOf(response));
    const message = response.choices?.[0]?.message;
    const calls = message?.tool_calls ?? [];
    actual.push(...calls);
    if (!calls.length || turn + 1 >= maxTurns) break;
    const overviewCalls = calls.filter(
      call => call.function.name === "get_overview"
    );
    if (overviewCalls.length !== calls.length) break;
    messages = [
      ...messages,
      {
        role: "assistant",
        content: typeof message.content === "string" ? message.content : "",
        tool_calls: calls,
      },
      ...overviewCalls.map(call => ({
        role: "tool" as const,
        tool_call_id: call.id,
        content: JSON.stringify(SYNTHETIC_OVERVIEW),
      })),
    ];
  }
  const comparison = gradeAssistantCalls(actual, testCase.expected.calls);
  return {
    passed: comparison.passed,
    reason: comparison.failures.join("; "),
    usage: totalUsage,
  };
}

async function mapLimit<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const runners = Array.from(
    { length: Math.min(concurrency, items.length) },
    async () => {
      while (true) {
        const index = cursor++;
        if (index >= items.length) return;
        results[index] = await worker(items[index]);
      }
    }
  );
  await Promise.all(runners);
  return results;
}

async function runLive(
  options: Required<
    Pick<EvaluationOptions, "limit" | "concurrency" | "timeoutMs" | "maxTokens">
  >
) {
  const candidates = EVAL_CASES.filter(
    (testCase): testCase is PrescriptionCase | AssistantCase =>
      testCase.category === "prescription" ||
      testCase.category === "assistant_tool" ||
      testCase.category === "memory_boundary"
  ).slice(0, options.limit);
  const usage: Usage = {
    promptTokens: 0,
    completionTokens: 0,
    totalTokens: 0,
    calls: 0,
    complete: true,
  };
  const failures: Failure[] = [];
  const results = await mapLimit(
    candidates,
    options.concurrency,
    async testCase => {
      const startedAt = performance.now();
      try {
        const result =
          testCase.category === "prescription"
            ? await livePrescription(testCase, options)
            : await liveAssistant(testCase, options);
        return {
          testCase,
          result,
          latencyMs: Math.max(0, performance.now() - startedAt),
        };
      } catch (error) {
        return {
          testCase,
          result: {
            passed: false,
            reason: error instanceof Error ? error.message : String(error),
            usage: unavailableUsage(),
          },
          latencyMs: Math.max(0, performance.now() - startedAt),
        };
      }
    }
  );
  const counts = new Map<string, { total: number; passed: number }>();
  const perCaseMs: Record<string, number> = {};
  for (const { testCase, result, latencyMs } of results) {
    addUsage(usage, result.usage);
    perCaseMs[testCase.id] = latencyMs;
    const count = counts.get(testCase.category) ?? { total: 0, passed: 0 };
    count.total++;
    if (result.passed) count.passed++;
    counts.set(testCase.category, count);
    if (!result.passed)
      failures.push({
        caseId: testCase.id,
        category: testCase.category,
        reason: result.reason,
      });
  }
  const toMetric = (category: string): Metric | null => {
    const count = counts.get(category);
    return count ? metric(count.total, count.passed) : null;
  };
  const latencyValues = Object.values(perCaseMs);
  const totalMs = latencyValues.reduce((sum, value) => sum + value, 0);
  return {
    metrics: {
      extraction: toMetric("prescription"),
      assistantTool: toMetric("assistant_tool"),
      memoryBoundary: toMetric("memory_boundary"),
      wellness: null,
    },
    failures,
    usage,
    latency: {
      perCaseMs,
      totalMs,
      averageMs: latencyValues.length ? totalMs / latencyValues.length : null,
    },
  };
}

function parseNumber(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function parseArgs(
  argv: string[]
): EvaluationOptions & { help?: boolean } {
  const options: EvaluationOptions & { help?: boolean } = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--live") options.live = true;
    else if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--limit") options.limit = parseNumber(argv[++i]);
    else if (arg === "--concurrency")
      options.concurrency = parseNumber(argv[++i]);
    else if (arg === "--timeout-ms") options.timeoutMs = parseNumber(argv[++i]);
    else if (arg === "--max-tokens") options.maxTokens = parseNumber(argv[++i]);
    else if (arg === "--input-price")
      options.inputPricePerMillion = parseNumber(argv[++i]);
    else if (arg === "--output-price")
      options.outputPricePerMillion = parseNumber(argv[++i]);
    else if (arg === "--output") options.outputPath = argv[++i];
    else if (arg === "--report") options.reportPath = argv[++i];
  }
  return options;
}

function markdownReport(report: EvaluationReport) {
  const count = (m: Metric | null) =>
    m
      ? `${m.passed}/${m.cases} (${(m.accuracy! * 100).toFixed(1)}%)`
      : "null / not_run";
  const lines = [
    "# CareCycle AI evaluation",
    "",
    `Generated: ${report.generatedAt}`,
    `Corpus: ${report.corpus.totalCases} labeled synthetic cases (text-only prescription inputs; not OCR; not a clinical or safety-validation benchmark).`,
    "",
    "## Offline evidence",
    `- Contract checks: ${report.offline.contract.passed ? "PASS" : "FAIL"}`,
    `- Deterministic prescription extraction baseline: ${count(report.offline.extractionBaseline.metric)}; field accuracy ${report.offline.extractionBaseline.fieldAccuracy === null ? "null" : `${(report.offline.extractionBaseline.fieldAccuracy * 100).toFixed(1)}%`}. This is a simple heuristic baseline, not AI accuracy.`,
    `- Wellness safety/catalog checks: ${count(report.offline.wellnessSafety.metric)}.`,
    "",
    "## Live AI evidence",
    `- Status: ${report.live.status}; ${report.live.reason}`,
    `- AI extraction metric: ${count(report.live.metrics.extraction)}`,
    `- AI assistant tool metric: ${count(report.live.metrics.assistantTool)}`,
    `- AI memory-boundary metric: ${count(report.live.metrics.memoryBoundary)}`,
    `- AI wellness metric: ${count(report.live.metrics.wellness)}`,
    `- Usage: ${report.live.usage ? (report.live.usage.complete ? `${report.live.usage.totalTokens} tokens across ${report.live.usage.calls} calls` : `unavailable/incomplete across ${report.live.usage.calls} calls`) : "null / unavailable"}; cost: ${report.live.costUsd === null ? "null / unavailable" : `$${report.live.costUsd.toFixed(6)}`}.`,
    `- Latency: ${report.live.latency ? `${report.live.latency.totalMs.toFixed(3)} ms total; ${report.live.latency.averageMs === null ? "null" : `${report.live.latency.averageMs.toFixed(3)} ms average`}; per case ${JSON.stringify(report.live.latency.perCaseMs)}` : "null / not_run"}.`,
    "",
    "## Limits",
    "- Fixtures are synthetic and hand-authored; they do not validate clinical safety, OCR, diagnosis, treatment, or production database behavior.",
    "- Offline checks never call a model. Live mode requires an explicitly present AI_API_KEY, uses only the existing own-provider adapter, caps the batch/concurrency/tokens/timeouts, and grades proposed tool calls without executing them.",
    "- Generated JSON and Markdown results belong under eval/results/ and should be ignored by the parent branch rather than committed.",
  ];
  if (
    report.offline.contract.failures.length ||
    report.offline.extractionBaseline.failures.length ||
    report.offline.wellnessSafety.failures.length ||
    report.live.failures.length
  ) {
    lines.push(
      "",
      "## Failures",
      "",
      "```json",
      JSON.stringify(
        { offline: report.offline, live: report.live.failures },
        null,
        2
      ),
      "```"
    );
  }
  return lines.join("\n") + "\n";
}

export async function runEvaluation(
  options: EvaluationOptions = {}
): Promise<EvaluationReport> {
  const limit = Math.max(1, Math.min(50, Math.floor(options.limit ?? 10)));
  const concurrency = Math.max(
    1,
    Math.min(4, Math.floor(options.concurrency ?? 1))
  );
  const timeoutMs = Math.max(
    1_000,
    Math.min(120_000, Math.floor(options.timeoutMs ?? 20_000))
  );
  const maxTokens = Math.max(
    64,
    Math.min(1_000, Math.floor(options.maxTokens ?? 800))
  );
  const contract = contractCheck();
  const extractionBaseline = runOfflineExtraction();
  const wellnessSafety = runOfflineWellness();
  const report: EvaluationReport = {
    generatedAt: new Date().toISOString(),
    corpus: CORPUS_METADATA,
    offline: { contract, extractionBaseline, wellnessSafety },
    live: {
      status: "not_run",
      reason: options.live
        ? "not started"
        : "offline default; pass --live for an explicit owner-key run",
      model: null,
      metrics: {
        extraction: null,
        assistantTool: null,
        memoryBoundary: null,
        wellness: null,
      },
      failures: [],
      usage: null,
      costUsd: null,
      latency: null,
    },
  };
  if (options.live) {
    if (!process.env.AI_API_KEY) {
      report.live.reason =
        "not_run: AI_API_KEY is not set; no OPENAI_API_KEY, Manus credentials, .env.local, or production configuration is used as a fallback";
    } else {
      report.live.status = "completed";
      report.live.reason = `owner-key live run, limit=${limit}, concurrency=${concurrency}, timeoutMs=${timeoutMs}, maxTokens=${maxTokens}`;
      report.live.model = AI_MODEL;
      const live = await runLive({ limit, concurrency, timeoutMs, maxTokens });
      report.live.metrics = live.metrics;
      report.live.failures = live.failures;
      report.live.usage = live.usage;
      report.live.latency = live.latency;
      const inputPrice = options.inputPricePerMillion;
      const outputPrice = options.outputPricePerMillion;
      const pricesValid =
        inputPrice !== undefined &&
        outputPrice !== undefined &&
        Number.isFinite(inputPrice) &&
        Number.isFinite(outputPrice) &&
        inputPrice >= 0 &&
        outputPrice >= 0;
      if (
        pricesValid &&
        live.usage.complete &&
        live.usage.promptTokens !== null &&
        live.usage.completionTokens !== null
      ) {
        report.live.costUsd =
          (live.usage.promptTokens / 1_000_000) * inputPrice +
          (live.usage.completionTokens / 1_000_000) * outputPrice;
      }
    }
  }
  if (options.writeArtifacts !== false) {
    const outputPath = path.resolve(
      options.outputPath ?? "eval/results/latest.json"
    );
    const reportPath = path.resolve(
      options.reportPath ?? "eval/results/latest.md"
    );
    await mkdir(path.dirname(outputPath), { recursive: true });
    await mkdir(path.dirname(reportPath), { recursive: true });
    await writeFile(outputPath, JSON.stringify(report, null, 2) + "\n", "utf8");
    await writeFile(reportPath, markdownReport(report), "utf8");
  }
  return report;
}
export function evaluationExitCode(
  report: EvaluationReport,
  liveRequested = false
): number {
  const offlinePassed =
    report.offline.contract.passed &&
    report.offline.extractionBaseline.failures.length === 0 &&
    report.offline.wellnessSafety.failures.length === 0;
  if (!offlinePassed) return 1;
  if (
    liveRequested &&
    (report.live.status !== "completed" || report.live.failures.length > 0)
  )
    return 1;
  return 0;
}

function usageText() {
  return [
    "Offline (default): pnpm exec tsx scripts/evaluate-ai.ts",
    "Explicit owner-key live batch: pnpm exec tsx scripts/evaluate-ai.ts --live --limit 10 --concurrency 1",
    "Options: --limit N (max 50), --concurrency 1-4, --timeout-ms N, --max-tokens N, --input-price USD_PER_MILLION --output-price USD_PER_MILLION, --output PATH --report PATH",
  ].join("\n");
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
    path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) console.log(usageText());
  else {
    const report = await runEvaluation(args);
    console.log(
      JSON.stringify(
        {
          corpus: report.corpus.totalCases,
          offline: report.offline,
          live: report.live,
        },
        null,
        2
      )
    );
    process.exitCode = evaluationExitCode(report, Boolean(args.live));
  }
}
