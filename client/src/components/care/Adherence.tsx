import { cn } from "@/lib/utils";
import { fmtDate, fmtQty } from "@/lib/format";
import { AlertTriangle, PackageOpen } from "lucide-react";

type Summary = {
  taken: number;
  missed: number;
  skipped: number;
  pending: number;
  rate: number | null;
};

export function AdherenceBars({
  byDay,
}: {
  byDay: (Summary & { date: string; label: string })[];
}) {
  const max = Math.max(
    1,
    ...byDay.map(d => d.taken + d.missed + d.skipped + d.pending)
  );
  return (
    <div className="flex h-40 items-end gap-2 sm:gap-3">
      {byDay.map(d => {
        const total = d.taken + d.missed + d.skipped + d.pending;
        return (
          <div key={d.date} className="flex flex-1 flex-col items-center gap-2">
            <div
              className="flex w-full max-w-10 flex-1 flex-col-reverse overflow-hidden rounded-sm bg-muted/60"
              title={`${fmtDate(d.date)}: ${d.taken} taken, ${d.missed} missed, ${d.skipped} skipped`}
            >
              <div
                className="flex w-full flex-col-reverse"
                style={{ height: `${(total / max) * 100}%` }}
              >
                <div className="bg-taken" style={{ flex: d.taken }} />
                <div className="bg-skipped/70" style={{ flex: d.skipped }} />
                <div className="bg-missed" style={{ flex: d.missed }} />
                <div className="bg-border" style={{ flex: d.pending }} />
              </div>
            </div>
            <div className="font-mono text-[0.65rem] uppercase tracking-wider text-muted-foreground">
              {d.label}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Legend() {
  const items = [
    ["bg-taken", "Taken"],
    ["bg-missed", "Missed"],
    ["bg-skipped/70", "Skipped"],
    ["bg-border", "Pending"],
  ];
  return (
    <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
      {items.map(([c, l]) => (
        <span key={l} className="inline-flex items-center gap-1.5">
          <span className={cn("h-2.5 w-2.5 rounded-sm", c)} />
          {l}
        </span>
      ))}
    </div>
  );
}

export function RatePill({ rate }: { rate: number | null }) {
  if (rate === null)
    return <span className="font-mono text-sm text-muted-foreground">—</span>;
  const cls =
    rate >= 90 ? "text-taken" : rate >= 70 ? "text-due" : "text-missed";
  return (
    <span
      className={cn("font-display text-2xl font-semibold tabular-nums", cls)}
    >
      {rate}%
    </span>
  );
}

/** Deliberately keeps new stock fields optional so older callers remain assignable. */
export type StockRow = {
  medicationId: number;
  name: string;
  stock: number;
  unit: string;
  dailyUnits: number;
  daysLeft: number | null;
  runOutDate?: string | null;
  refillBy?: string | null;
  thresholdDays: number;
  asNeeded?: boolean;
  low: boolean;
  empty: boolean;
};

export function SupplyGauge({ s }: { s: StockRow }) {
  const horizon = Math.max(s.thresholdDays * 3, 14);
  const pct =
    s.asNeeded || s.daysLeft === null
      ? 0
      : Math.min(100, (s.daysLeft / horizon) * 100);
  const color = s.empty ? "bg-missed" : s.low ? "bg-due" : "bg-taken";
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="truncate font-medium">{s.name}</span>
        <span className="shrink-0 font-mono text-xs text-muted-foreground">
          {fmtQty(s.stock)} {s.unit}
          {!s.asNeeded && s.daysLeft !== null && <> · {s.daysLeft}d</>}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className={cn("h-full rounded-full transition-all", color)}
          style={{ width: `${Math.max(pct, s.stock > 0 ? 4 : 0)}%` }}
        />
      </div>
      {!s.asNeeded && (s.runOutDate || s.refillBy) && (
        <div className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
          <span>Runs out ~{s.runOutDate ? fmtDate(s.runOutDate) : "—"}</span>
          <span>Refill by {s.refillBy ? fmtDate(s.refillBy) : "—"}</span>
        </div>
      )}
    </div>
  );
}

export function RefillNudge({
  s,
  action,
}: {
  s: StockRow;
  action?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-md border px-4 py-3",
        s.empty
          ? "border-missed/40 bg-[color-mix(in_oklab,var(--missed)_7%,var(--card))]"
          : "border-due/40 bg-[color-mix(in_oklab,var(--due)_8%,var(--card))]"
      )}
    >
      {s.empty ? (
        <PackageOpen className="mt-0.5 h-4 w-4 shrink-0 text-missed" />
      ) : (
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-due" />
      )}
      <div className="min-w-0 flex-1 text-sm">
        <div className="font-semibold text-ink">
          {s.empty ? `${s.name} has run out` : `Refill ${s.name} soon`}
        </div>
        <div className="text-muted-foreground">
          {s.empty
            ? "No stock left — doses can't be taken until it's refilled."
            : s.asNeeded
              ? `${fmtQty(s.stock)} ${s.unit} on hand — keep an eye on stock.`
              : `About ${s.daysLeft} day${s.daysLeft === 1 ? "" : "s"} left (${fmtQty(s.stock)} ${s.unit}). Runs out ~${s.runOutDate ? fmtDate(s.runOutDate) : "soon"}; refill by ${s.refillBy ? fmtDate(s.refillBy) : "soon"}.`}
        </div>
      </div>
      {action}
    </div>
  );
}
