import { fmtTime, type DoseStatus } from "@/lib/format";
import { cn } from "@/lib/utils";
import { DateTime } from "luxon";
import { Check } from "lucide-react";

export type HistoryDose = {
  medicationId: number;
  medicationName: string;
  time: string;
  localDate: string;
  status: DoseStatus;
  scheduledFor: string;
  prn?: boolean;
  ack?: { name: string; note: string | null; at: string } | null;
};

export type HistoryLedgerLabels = {
  noDosesScheduled?: string;
  acknowledge?: string;
  status?: Partial<Record<DoseStatus, string>>;
  handledBy?: (name: string, note: string | null, time: string) => string;
};

const mark: Record<DoseStatus, string> = {
  taken: "bg-taken text-primary-foreground",
  missed: "bg-missed text-white",
  skipped: "bg-skipped/70 text-white",
  due: "bg-due text-white",
  upcoming: "border border-dashed border-border text-muted-foreground",
};
const glyph: Record<DoseStatus, string> = { taken: "✓", missed: "✕", skipped: "–", due: "!", upcoming: "·" };

function localizedDate(iso: string, format: string, locale?: string) {
  const date = DateTime.fromISO(iso).setLocale(locale ?? "en");
  return date.isValid ? date.toFormat(format) : iso;
}

function localizedTime(time: string, locale?: string) {
  if (!locale) return fmtTime(time);
  const date = DateTime.fromFormat(time, "HH:mm").setLocale(locale);
  return date.isValid ? date.toLocaleString(DateTime.TIME_SIMPLE) : fmtTime(time);
}

function localizedIsoTime(iso: string, locale?: string) {
  const date = DateTime.fromISO(iso).setLocale(locale ?? "en");
  return date.isValid ? date.toLocaleString(DateTime.TIME_SIMPLE) : iso;
}

/** Day-by-day ledger: rows are days (newest first), each dose a small stamped cell. */
export function HistoryLedger({
  history,
  days,
  locale,
  labels,
  onAcknowledge,
}: {
  history: HistoryDose[];
  days: string[];
  locale?: string;
  labels?: HistoryLedgerLabels;
  onAcknowledge?: (dose: HistoryDose) => void;
}) {
  const ordered = [...days].reverse();
  const statusText = (status: DoseStatus) => labels?.status?.[status] ?? status;

  return (
    <div className="divide-y divide-border">
      {ordered.map(date => {
        const items = history.filter(h => h.localDate === date && !h.prn);
        return (
          <div key={date} className="grid grid-cols-[6.5rem_1fr] items-start gap-3 py-3">
            <div>
              <div className="font-display text-base font-medium">{localizedDate(date, "ccc d", locale)}</div>
              <div className="eyebrow">{localizedDate(date, "LLL", locale)}</div>
            </div>
            {items.length ? (
              <div className="flex flex-wrap gap-1.5">
                {items.map(h => {
                  const ackText = h.ack
                    ? labels?.handledBy
                      ? labels.handledBy(h.ack.name, h.ack.note, localizedIsoTime(h.ack.at, locale))
                      : `Handled by ${h.ack.name}${h.ack.note ? ` · ${h.ack.note}` : ""}`
                    : "";
                  const title = `${h.medicationName} · ${localizedTime(h.time, locale)} · ${statusText(h.status)}${ackText ? ` · ${ackText}` : ""}`;
                  return (
                    <span
                      key={`${h.medicationId}@${h.scheduledFor}`}
                      title={title}
                      className={cn("relative inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs", mark[h.status])}
                    >
                      <span className="font-mono font-semibold">{glyph[h.status]}</span>
                      <span className="max-w-[9rem] truncate">{h.medicationName}</span>
                      <span className="font-mono opacity-80">{localizedTime(h.time, locale)}</span>
                      {h.ack && (
                        <span className="inline-flex items-center" aria-label={title}>
                          <Check className="h-3 w-3" strokeWidth={3} />
                        </span>
                      )}
                      {h.status === "missed" && !h.ack && onAcknowledge && (
                        <button
                          type="button"
                          className="ml-1 rounded border border-current/40 px-1.5 py-0.5 text-[0.65rem] font-medium hover:bg-white/10"
                          onClick={() => onAcknowledge(h)}
                        >
                          {labels?.acknowledge ?? "I'm handling this"}
                        </button>
                      )}
                    </span>
                  );
                })}
              </div>
            ) : (
              <span className="pt-1 text-sm text-muted-foreground">{labels?.noDosesScheduled ?? "No doses scheduled"}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
