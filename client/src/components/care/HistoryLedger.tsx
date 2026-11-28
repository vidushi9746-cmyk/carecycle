import { fmtDate, fmtTime, type DoseStatus } from "@/lib/format";
import { cn } from "@/lib/utils";

type H = { medicationId: number; medicationName: string; time: string; localDate: string; status: DoseStatus; scheduledFor: string };

const mark: Record<DoseStatus, string> = {
  taken: "bg-taken text-primary-foreground",
  missed: "bg-missed text-white",
  skipped: "bg-skipped/70 text-white",
  due: "bg-due text-white",
  upcoming: "border border-dashed border-border text-muted-foreground",
};
const glyph: Record<DoseStatus, string> = { taken: "✓", missed: "✕", skipped: "–", due: "!", upcoming: "·" };

/** Day-by-day ledger: rows are days (newest first), each dose a small stamped cell. */
export function HistoryLedger({ history, days }: { history: H[]; days: string[] }) {
  const ordered = [...days].reverse();
  return (
    <div className="divide-y divide-border">
      {ordered.map(date => {
        const items = history.filter(h => h.localDate === date);
        return (
          <div key={date} className="grid grid-cols-[6.5rem_1fr] items-start gap-3 py-3">
            <div>
              <div className="font-display text-base font-medium">{fmtDate(date, "ccc d")}</div>
              <div className="eyebrow">{fmtDate(date, "LLL")}</div>
            </div>
            {items.length ? (
              <div className="flex flex-wrap gap-1.5">
                {items.map(h => (
                  <span
                    key={`${h.medicationId}@${h.scheduledFor}`}
                    title={`${h.medicationName} · ${fmtTime(h.time)} · ${h.status}`}
                    className={cn("inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs", mark[h.status])}
                  >
                    <span className="font-mono font-semibold">{glyph[h.status]}</span>
                    <span className="max-w-[9rem] truncate">{h.medicationName}</span>
                    <span className="font-mono opacity-80">{fmtTime(h.time)}</span>
                  </span>
                ))}
              </div>
            ) : (
              <span className="pt-1 text-sm text-muted-foreground">No doses scheduled</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
