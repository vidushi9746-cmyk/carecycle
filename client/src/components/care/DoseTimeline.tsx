import { Button } from "@/components/ui/button";
import { fmtTime, type DoseStatus } from "@/lib/format";
import { cn } from "@/lib/utils";
import { DateTime } from "luxon";
import { Check, Clock3, Loader2, Undo2 } from "lucide-react";
import { StatusStamp } from "./StatusStamp";

export type TimelineDose = {
  medicationId: number;
  medicationName: string;
  strength: string | null;
  dose: string;
  amount?: number;
  instructions: string | null;
  time: string;
  localDate?: string;
  scheduledFor: string;
  status: DoseStatus;
  loggedAt: string | null;
  loggedBy?: string | null;
  prn?: boolean;
  ack?: { name: string; note: string | null; at: string } | null;
  snoozedUntil?: string | null;
};

export type DoseTimelineLabelKey =
  | "statusTaken"
  | "statusMissed"
  | "statusDue"
  | "statusUpcoming"
  | "statusSkipped"
  | "asNeeded"
  | "loggedBy"
  | "handledBy"
  | "acknowledge"
  | "snooze"
  | "snoozedUntil";

export type DoseTimelineLabels = {
  status?: Partial<Record<DoseStatus, string>>;
  asNeeded?: string;
  loggedBy?: (name: string) => string;
  handledBy?: (name: string, note: string | null, time: string) => string;
  acknowledge?: string;
  snooze?: string;
  snoozedUntil?: (time: string) => string;
};

export type DoseTimelineLabeler = (key: DoseTimelineLabelKey, vars?: Record<string, string>) => string;

type Props = {
  doses: TimelineDose[];
  readOnly?: boolean;
  pendingKey?: string | null;
  onLog?: (dose: TimelineDose, status: "taken" | "skipped" | "clear") => void;
  onAcknowledge?: (dose: TimelineDose) => void;
  labels?: DoseTimelineLabels | DoseTimelineLabeler;
  onSnooze?: (dose: TimelineDose) => void;
  locale?: string;
};

export const doseKey = (d: { medicationId: number; scheduledFor: string }) => `${d.medicationId}@${d.scheduledFor}`;

const statusLabelKey: Record<DoseStatus, DoseTimelineLabelKey> = {
  taken: "statusTaken",
  missed: "statusMissed",
  due: "statusDue",
  upcoming: "statusUpcoming",
  skipped: "statusSkipped",
};

function localTime(time: string, locale?: string) {
  if (!locale) return fmtTime(time);
  const date = DateTime.fromFormat(time, "HH:mm").setLocale(locale);
  return date.isValid ? date.toLocaleString(DateTime.TIME_SIMPLE) : fmtTime(time);
}

function isoTime(iso: string, locale?: string) {
  const date = DateTime.fromISO(iso).setLocale(locale ?? "en");
  return date.isValid ? date.toLocaleString(DateTime.TIME_SIMPLE) : iso;
}

function fallbackHandledBy(name: string, note: string | null, time: string) {
  return `Handled by ${name}${note ? ` · ${note}` : ""}${time ? ` · ${time}` : ""}`;
}

export function DoseTimeline({ doses, readOnly, pendingKey, onLog, onAcknowledge, labels, onSnooze, locale }: Props) {
  const label = (key: DoseTimelineLabelKey, fallback: string, vars?: Record<string, string>) => {
    if (typeof labels === "function") return labels(key, vars);
    return fallback;
  };

  const statusLabel = (status: DoseStatus) => {
    const key = statusLabelKey[status];
    const fallback = { taken: "Taken", missed: "Missed", due: "Due now", upcoming: "Upcoming", skipped: "Skipped" }[status];
    if (typeof labels === "object" && labels?.status?.[status]) return labels.status[status]!;
    return label(key, fallback);
  };

  // Group by time slot to read like a dosing card.
  const slots = new Map<string, TimelineDose[]>();
  for (const d of doses) slots.set(d.time, [...(slots.get(d.time) ?? []), d]);

  return (
    <ol className="relative">
      {Array.from(slots.entries()).map(([time, items], idx) => {
        const slotStatus = items.some(i => i.status === "due") ? "due" : items.every(i => i.status === "taken") ? "taken" : null;
        return (
          <li key={time} className="relative grid grid-cols-[4.75rem_1fr] gap-x-4 sm:grid-cols-[6rem_1fr]">
            <div className="relative pt-4 text-right">
              <div
                className={cn(
                  "font-mono text-sm font-medium tabular-nums",
                  slotStatus === "due" ? "text-due" : "text-ink/80"
                )}
              >
                {localTime(time, locale)}
              </div>
              <span
                className={cn(
                  "absolute -right-[9px] top-[1.3rem] h-2.5 w-2.5 rounded-full border-2 border-card",
                  slotStatus === "taken" ? "bg-taken" : slotStatus === "due" ? "bg-due ring-4 ring-due/20" : "bg-border"
                )}
              />
              {idx < slots.size - 1 && <span className="absolute -right-[5px] top-8 h-[calc(100%-1rem)] w-px bg-border" />}
            </div>
            <div className="space-y-2 pb-4 pt-2">
              {items.map(d => {
                const k = doseKey(d);
                const busy = pendingKey === k;
                const ackTime = d.ack ? isoTime(d.ack.at, locale) : "";
                return (
                  <div
                    key={k}
                    className={cn(
                      "flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border bg-card/70 px-4 py-3 transition-colors",
                      d.status === "due" && "border-due/50 bg-[color-mix(in_oklab,var(--due)_7%,var(--card))]",
                      d.status === "missed" && "border-missed/30",
                      d.status === "taken" && "opacity-90"
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="font-display text-[1.05rem] font-medium leading-tight">
                        {d.medicationName}
                        {d.strength && <span className="ml-1.5 font-sans text-sm font-normal text-muted-foreground">{d.strength}</span>}
                        {d.prn && (
                          <span className="ml-2 inline-flex rounded border border-primary/30 px-1.5 py-0.5 align-middle font-mono text-[0.6rem] uppercase tracking-wider text-primary">
                            {typeof labels === "object" && labels?.asNeeded ? labels.asNeeded : label("asNeeded", "as needed")}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-sm text-muted-foreground">
                        {d.dose}
                        {d.instructions && <span> · {d.instructions}</span>}
                      </div>
                      {d.status === "taken" && d.loggedBy && (
                        <div className="mt-1 text-xs text-muted-foreground">
                          {typeof labels === "object" && labels?.loggedBy ? labels.loggedBy(d.loggedBy) : label("loggedBy", `by ${d.loggedBy}`, { name: d.loggedBy })}
                        </div>
                      )}
                      {d.ack && (
                        <div className="mt-1 text-xs text-primary">
                          {typeof labels === "object" && labels?.handledBy
                            ? labels.handledBy(d.ack.name, d.ack.note, ackTime)
                            : label("handledBy", fallbackHandledBy(d.ack.name, d.ack.note, ackTime), {
                                name: d.ack.name,
                                note: d.ack.note ? ` · ${d.ack.note}` : "",
                                time: ackTime ? ` · ${ackTime}` : "",
                              })}
                        </div>
                      )}
                      {d.snoozedUntil && (
                        <div className="mt-1 inline-flex items-center gap-1 text-xs text-due">
                          <Clock3 className="h-3 w-3" />
                          {typeof labels === "object" && labels?.snoozedUntil
                            ? labels.snoozedUntil(isoTime(d.snoozedUntil, locale))
                            : label("snoozedUntil", `snoozed until ${isoTime(d.snoozedUntil, locale)}`, { time: isoTime(d.snoozedUntil, locale) })}
                        </div>
                      )}
                    </div>
                    <StatusStamp status={d.status} animate={d.status === "taken"} label={statusLabel(d.status)} />
                    {d.status === "missed" && !d.prn && !d.ack && onAcknowledge && (
                      <Button size="sm" variant="outline" onClick={() => onAcknowledge(d)}>
                        {typeof labels === "object" && labels.acknowledge ? labels.acknowledge : label("acknowledge", "I'm handling this")}
                      </Button>
                    )}
                    {d.status === "due" && onSnooze && (
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => onSnooze(d)} className="text-muted-foreground">
                        {typeof labels === "object" && labels.snooze ? labels.snooze : label("snooze", "Snooze 15 min")}
                      </Button>
                    )}
                    {!readOnly && onLog && (
                      <div className="flex items-center gap-1.5">
                        {d.status === "taken" || d.status === "skipped" ? (
                          <Button size="sm" variant="ghost" disabled={busy} onClick={() => onLog(d, "clear")} className="text-muted-foreground">
                            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Undo2 className="h-4 w-4" />}
                            Undo
                          </Button>
                        ) : (
                          <>
                            <Button size="sm" disabled={busy} onClick={() => onLog(d, "taken")}>
                              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                              Taken
                            </Button>
                            <Button size="sm" variant="ghost" disabled={busy} onClick={() => onLog(d, "skipped")} className="text-muted-foreground">
                              Skip
                            </Button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
