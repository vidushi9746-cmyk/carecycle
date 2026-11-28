import { Button } from "@/components/ui/button";
import { fmtTime, type DoseStatus } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Check, Loader2, Undo2 } from "lucide-react";
import { StatusStamp } from "./StatusStamp";

export type TimelineDose = {
  medicationId: number;
  medicationName: string;
  strength: string | null;
  dose: string;
  instructions: string | null;
  time: string;
  scheduledFor: string;
  status: DoseStatus;
  loggedAt: string | null;
};

type Props = {
  doses: TimelineDose[];
  readOnly?: boolean;
  pendingKey?: string | null;
  onLog?: (dose: TimelineDose, status: "taken" | "skipped" | "clear") => void;
};

export const doseKey = (d: { medicationId: number; scheduledFor: string }) => `${d.medicationId}@${d.scheduledFor}`;

export function DoseTimeline({ doses, readOnly, pendingKey, onLog }: Props) {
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
                {fmtTime(time)}
              </div>
              {/* spine */}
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
                      </div>
                      <div className="mt-0.5 text-sm text-muted-foreground">
                        {d.dose}
                        {d.instructions && <span> · {d.instructions}</span>}
                      </div>
                    </div>
                    <StatusStamp status={d.status} animate={d.status === "taken"} />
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
