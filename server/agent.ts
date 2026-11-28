import { DateTime } from "luxon";
import type { Patient } from "../drizzle/schema";
import { invokeLLM, type Message, type Tool } from "./_core/llm";
import { AI_MODEL, textOf } from "./ai";
import * as care from "./care";
import { formatDose, normalizeTimes, todayIn } from "./lib/schedule";

type Action = { tool: string; summary: string };

const tools: Tool[] = [
  {
    type: "function",
    function: {
      name: "get_overview",
      description:
        "Get the patient's current medicines (with ids), today's dose timeline with statuses, stock/refill status, and 7-day adherence.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "add_medication",
      description: "Add a new medicine to the patient's cabinet with reminder times.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string" },
          strength: { type: "string", description: "e.g. 500 mg" },
          form: { type: "string", description: "tablet, capsule, syrup..." },
          dosePerIntake: { type: "number", description: "units per intake, default 1" },
          doseUnit: { type: "string", description: "tablet, capsule, ml, drop, puff..." },
          times: { type: "array", items: { type: "string" }, description: "24h local HH:MM reminder times" },
          instructions: { type: "string", description: "e.g. After food" },
          purpose: { type: "string" },
          stockQuantity: { type: "number", description: "units currently on hand" },
          refillThresholdDays: { type: "number", description: "nudge when days left <= this; default 5" },
          durationDays: { type: "number", description: "course length in days; 0 = ongoing" },
        },
        required: ["name", "times"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_medication",
      description:
        "Update an existing medicine: reminder times, dose, instructions, stock (set or add units after a refill), refill threshold, or pause/resume (active).",
      parameters: {
        type: "object",
        properties: {
          medicationId: { type: "number" },
          times: { type: "array", items: { type: "string" } },
          dosePerIntake: { type: "number" },
          doseUnit: { type: "string" },
          instructions: { type: "string" },
          strength: { type: "string" },
          stockQuantity: { type: "number", description: "set absolute stock" },
          addStock: { type: "number", description: "add units to current stock (refill)" },
          refillThresholdDays: { type: "number" },
          active: { type: "boolean" },
          endDate: { type: "string", description: "yyyy-MM-dd" },
        },
        required: ["medicationId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "log_dose",
      description:
        "Log a scheduled dose as taken or skipped (or clear a log). Taken doses deduct stock automatically.",
      parameters: {
        type: "object",
        properties: {
          medicationId: { type: "number" },
          time: { type: "string", description: "the scheduled HH:MM slot" },
          date: { type: "string", description: "local yyyy-MM-dd, defaults to today" },
          status: { type: "string", enum: ["taken", "skipped", "clear"] },
        },
        required: ["medicationId", "time", "status"],
      },
    },
  },
];

async function runTool(patient: Patient, name: string, args: any, actions: Action[]): Promise<unknown> {
  const tz = patient.timezone;
  switch (name) {
    case "get_overview": {
      const o = await care.patientOverview(patient);
      return {
        localNow: DateTime.now().setZone(tz).toFormat("yyyy-MM-dd HH:mm"),
        medicines: o.meds.map(m => ({
          id: m.id,
          name: m.name,
          strength: m.strength,
          dose: formatDose(m),
          times: m.times,
          instructions: m.instructions,
          active: m.active,
          stock: Number(m.stockQuantity),
          endDate: m.endDate,
        })),
        today: o.todayDoses.map(d => ({ medicationId: d.medicationId, name: d.medicationName, time: d.time, status: d.status })),
        refill: o.stock.map(s => ({ name: s.name, daysLeft: s.daysLeft, low: s.low, runOutDate: s.runOutDate })),
        adherence7d: o.adherence.overall,
      };
    }
    case "add_medication": {
      const times = normalizeTimes(args.times ?? []);
      const today = todayIn(tz);
      const endDate =
        args.durationDays > 0 ? DateTime.fromISO(today).plus({ days: Math.round(args.durationDays) - 1 }).toISODate() : null;
      const med = await care.createMedication(patient.id, {
        name: String(args.name).slice(0, 160),
        strength: args.strength || null,
        form: args.form || null,
        dosePerIntake: args.dosePerIntake > 0 ? args.dosePerIntake : 1,
        doseUnit: args.doseUnit || "tablet",
        times,
        instructions: args.instructions || null,
        purpose: args.purpose || null,
        stockQuantity: Math.max(0, args.stockQuantity ?? 0),
        refillThresholdDays: args.refillThresholdDays ?? 5,
        startDate: today,
        endDate,
      });
      actions.push({ tool: name, summary: `Added ${med.name} at ${times.join(", ") || "no set times"}` });
      return { ok: true, medicationId: med.id, times };
    }
    case "update_medication": {
      const med = await care.getMedication(patient.id, Number(args.medicationId));
      const patch: Partial<care.MedicationInput> = {};
      if (Array.isArray(args.times)) patch.times = normalizeTimes(args.times);
      for (const k of ["dosePerIntake", "doseUnit", "instructions", "strength", "refillThresholdDays", "active", "endDate"] as const) {
        if (args[k] !== undefined) (patch as any)[k] = args[k];
      }
      if (typeof args.stockQuantity === "number") patch.stockQuantity = Math.max(0, args.stockQuantity);
      if (typeof args.addStock === "number") patch.stockQuantity = Math.max(0, Number(med.stockQuantity) + args.addStock);
      const updated = await care.updateMedication(patient.id, med.id, patch);
      const bits = [] as string[];
      if (patch.times) bits.push(`times → ${updated.times.join(", ")}`);
      if (patch.stockQuantity !== undefined) bits.push(`stock → ${Number(updated.stockQuantity)} ${updated.doseUnit}`);
      if (patch.active !== undefined) bits.push(updated.active ? "resumed" : "paused");
      if (patch.dosePerIntake !== undefined || patch.doseUnit) bits.push(`dose → ${formatDose(updated)}`);
      if (patch.instructions !== undefined) bits.push(`instructions updated`);
      if (patch.refillThresholdDays !== undefined) bits.push(`refill alert at ${updated.refillThresholdDays} days`);
      if (patch.endDate !== undefined) bits.push(`ends ${updated.endDate}`);
      actions.push({ tool: name, summary: `Updated ${updated.name}${bits.length ? `: ${bits.join("; ")}` : ""}` });
      return { ok: true, medication: { id: updated.id, times: updated.times, stock: Number(updated.stockQuantity), active: updated.active } };
    }
    case "log_dose": {
      const med = await care.getMedication(patient.id, Number(args.medicationId));
      const date = args.date || todayIn(tz);
      const time = String(args.time);
      if (!med.times.includes(time)) {
        return { ok: false, error: `${med.name} has no scheduled ${time} dose. Scheduled times: ${med.times.join(", ")}` };
      }
      const problem = care.slotProblem(patient, med, DateTime.fromJSDate(care.slotInstant(patient, date, time)).setZone(tz));
      if (problem) return { ok: false, error: problem };
      await care.logDose({
        patient,
        medicationId: med.id,
        scheduledFor: care.slotInstant(patient, date, time),
        status: args.status,
        source: "assistant",
      });
      const verb = args.status === "clear" ? "Cleared log for" : args.status === "taken" ? "Logged taken:" : "Logged skipped:";
      actions.push({ tool: name, summary: `${verb} ${med.name} ${time}${date !== todayIn(tz) ? ` on ${date}` : ""}` });
      const fresh = await care.getMedication(patient.id, med.id);
      return { ok: true, stockLeft: Number(fresh.stockQuantity) };
    }
    default:
      return { ok: false, error: `Unknown tool ${name}` };
  }
}

function systemPrompt(patient: Patient) {
  const now = DateTime.now().setZone(patient.timezone);
  return `You are Dosewise, a calm, warm caregiver assistant helping a family caregiver manage medicines for ${patient.name}.
Patient profile: age ${patient.age ?? "unknown"}; conditions: ${patient.conditions || "none recorded"}; allergies: ${patient.allergies || "none recorded"}; notes: ${patient.notes || "none"}.
Patient's local time now: ${now.toFormat("cccc d LLLL yyyy, HH:mm")} (${patient.timezone}).

You can act using tools: always call get_overview first when the question involves the patient's medicines, schedule, stock or adherence, so you use real ids and data.
When the caregiver asks you to do something (add a medicine, change reminder times, log a dose, record a refill, pause a medicine), do it with the tools, then confirm briefly what you changed.
If a request is ambiguous (e.g. which dose slot), pick the obvious one if there is only one candidate, otherwise ask.
Explain medicines in plain language. You are not a doctor: for dose changes, new symptoms, or serious side effects, advise contacting the prescriber; for emergencies, advise calling local emergency services.
Keep answers short and skimmable (markdown, short bullets).`;
}

export async function runAssistant(patient: Patient, userMessage: string) {
  const history = await care.chatHistory(patient.id, 20);
  const messages: Message[] = [
    { role: "system", content: systemPrompt(patient) },
    ...history.map(h => ({ role: h.role, content: h.content }) as Message),
    { role: "user", content: userMessage },
  ];
  await care.addChatMessage({ patientId: patient.id, role: "user", content: userMessage });

  const actions: Action[] = [];
  let reply = "";
  for (let step = 0; step < 6; step++) {
    const res = await invokeLLM({ model: AI_MODEL, messages, tools, toolChoice: "auto" });
    const msg = res.choices?.[0]?.message;
    const calls = msg?.tool_calls ?? [];
    if (!calls.length) {
      reply = textOf(res).trim();
      break;
    }
    messages.push({ role: "assistant", content: (msg?.content as string) || "", tool_calls: calls } as any);
    for (const call of calls) {
      let output: unknown;
      try {
        const args = call.function.arguments ? JSON.parse(call.function.arguments) : {};
        output = await runTool(patient, call.function.name, args, actions);
      } catch (e) {
        output = { ok: false, error: e instanceof Error ? e.message : String(e) };
      }
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(output) });
    }
  }
  if (!reply) {
    reply = actions.length
      ? `Done:\n${actions.map(a => `- ${a.summary}`).join("\n")}`
      : "Sorry, I couldn't put an answer together just now. Please try again.";
  }
  await care.addChatMessage({ patientId: patient.id, role: "assistant", content: reply, actions });
  return { reply, actions };
}
