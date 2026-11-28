import { PageBody, PageHeader } from "@/components/AppShell";
import { AdherenceBars, Legend, RatePill, RefillNudge, SupplyGauge } from "@/components/care/Adherence";
import { DoseTimeline, doseKey, type TimelineDose } from "@/components/care/DoseTimeline";
import { Button } from "@/components/ui/button";
import { useNotificationPermission } from "@/hooks/useReminders";
import { fmtDate, relative } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { BellRing, Loader2, MessageCircleHeart, Plus, ScanLine, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Link } from "wouter";

export function useLogDose(patientId: number) {
  const utils = trpc.useUtils();
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const m = trpc.doses.log.useMutation({
    onSettled: () => {
      setPendingKey(null);
      utils.patients.overview.invalidate({ patientId });
      utils.meds.list.invalidate({ patientId });
      utils.doses.due.invalidate();
      utils.patients.list.invalidate();
      utils.alerts.list.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const log = (d: TimelineDose, status: "taken" | "skipped" | "clear") => {
    setPendingKey(doseKey(d));
    m.mutate({ patientId, medicationId: d.medicationId, scheduledFor: d.scheduledFor, status });
  };
  return { log, pendingKey };
}

export default function Today({ patientId }: { patientId: number }) {
  const q = trpc.patients.overview.useQuery({ patientId }, { refetchInterval: 60_000 });
  const { log, pendingKey } = useLogDose(patientId);
  const { perm, request } = useNotificationPermission();

  if (q.isLoading) return <PageBody><Loader2 className="h-5 w-5 animate-spin text-primary" /></PageBody>;
  if (q.error || !q.data)
    return (
      <PageBody>
        <p className="text-missed">Couldn't load today's schedule. <Button variant="link" onClick={() => q.refetch()}>Retry</Button></p>
      </PageBody>
    );

  const { patient, todayDoses, refillNudges, stock, adherence, alerts, today, meds } = q.data;
  const taken = todayDoses.filter(d => d.status === "taken").length;
  const missed = todayDoses.filter(d => d.status === "missed").length;
  const due = todayDoses.filter(d => d.status === "due").length;

  return (
    <>
      <PageHeader
        eyebrow={`${fmtDate(today, "cccc, d LLLL")} · ${patient.timezone.replace(/_/g, " ")}`}
        title={`${patient.name}'s day`}
        description={
          todayDoses.length
            ? `${taken} of ${todayDoses.length} doses taken${missed ? `, ${missed} missed` : ""}${due ? ` · ${due} due now` : ""}.`
            : "No doses scheduled today."
        }
      >
        <Button variant="outline" asChild>
          <Link href={`/p/${patientId}/assistant`}>
            <MessageCircleHeart className="h-4 w-4" /> Ask the assistant
          </Link>
        </Button>
        <Button asChild>
          <Link href={`/p/${patientId}/scan`}>
            <ScanLine className="h-4 w-4" /> Scan
          </Link>
        </Button>
      </PageHeader>

      <PageBody className="grid gap-8 xl:grid-cols-[1fr_22rem]">
        <section className="min-w-0 space-y-5">
          {perm === "default" && (
            <div className="flex flex-wrap items-center gap-3 rounded-md border border-primary/30 bg-primary/5 px-4 py-3 text-sm">
              <BellRing className="h-4 w-4 text-primary" />
              <span className="flex-1">Turn on browser reminders so you hear about each dose when it's due.</span>
              <Button size="sm" onClick={request}>Enable reminders</Button>
            </div>
          )}

          <div className="rx-label ledger-lines p-4 sm:p-6">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-xl font-medium">Dosing card</h2>
              <span className="eyebrow">Missed after {patient.graceMinutes} min</span>
            </div>
            {todayDoses.length ? (
              <DoseTimeline doses={todayDoses} onLog={log} pendingKey={pendingKey} />
            ) : (
              <div className="py-10 text-center">
                <p className="text-muted-foreground">
                  {meds.length ? "Nothing scheduled for today." : "No medicines yet. Scan a prescription or add one by hand."}
                </p>
                {!meds.length && (
                  <div className="mt-4 flex justify-center gap-2">
                    <Button asChild>
                      <Link href={`/p/${patientId}/scan`}><ScanLine className="h-4 w-4" /> Scan prescription</Link>
                    </Button>
                    <Button variant="outline" asChild>
                      <Link href={`/p/${patientId}/cabinet?add=1`}><Plus className="h-4 w-4" /> Add manually</Link>
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        <aside className="space-y-6">
          {refillNudges.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="eyebrow">Refill nudges</h3>
              {refillNudges.map(s => (
                <RefillNudge key={s.medicationId} s={s} />
              ))}
              <Link href={`/p/${patientId}/cabinet`} className="inline-block text-sm text-primary underline-offset-4 hover:underline">
                Update stock in the cabinet →
              </Link>
            </div>
          )}

          <div className="rx-label space-y-4 p-5">
            <div className="flex items-end justify-between">
              <div>
                <h3 className="eyebrow">7-day adherence</h3>
                <RatePill rate={adherence.overall.rate} />
              </div>
              <Link href={`/p/${patientId}/adherence`} className="text-sm text-primary hover:underline">Details</Link>
            </div>
            <AdherenceBars byDay={adherence.byDay} />
            <Legend />
          </div>

          {stock.length > 0 && (
            <div className="rx-label space-y-4 p-5">
              <h3 className="eyebrow">Supply on hand</h3>
              {stock.map(s => (
                <SupplyGauge key={s.medicationId} s={s} />
              ))}
            </div>
          )}

          {alerts.length > 0 && (
            <div className="space-y-2">
              <h3 className="eyebrow">Recent alerts</h3>
              {alerts.slice(0, 5).map(a => (
                <div key={a.id} className={cn("flex gap-2.5 rounded-md border bg-card/70 px-3 py-2.5 text-sm", !a.readAt && "border-l-4 border-l-missed")}>
                  <TriangleAlert className={cn("mt-0.5 h-4 w-4 shrink-0", a.kind === "missed_dose" ? "text-missed" : "text-due")} />
                  <div className="min-w-0">
                    <div className="font-medium">{a.title}</div>
                    <div className="text-xs text-muted-foreground">{relative(a.createdAt)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </aside>
      </PageBody>
    </>
  );
}
