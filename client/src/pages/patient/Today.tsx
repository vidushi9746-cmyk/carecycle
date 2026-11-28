import { PageBody, PageHeader } from "@/components/AppShell";
import { AdherenceBars, Legend, RatePill, RefillNudge, SupplyGauge } from "@/components/care/Adherence";
import { DoseTimeline, doseKey, type TimelineDose } from "@/components/care/DoseTimeline";
import { Button } from "@/components/ui/button";
import { useNotificationPermission } from "@/hooks/useReminders";
import { fmtDate, relative } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { BellRing, Loader2, MessageCircleHeart, Pill, Plus, ScanLine, TriangleAlert } from "lucide-react";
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
  const snoozeM = trpc.doses.snooze.useMutation({
    onSuccess: () => {
      toast("Snoozed for 15 minutes");
      utils.patients.overview.invalidate({ patientId });
      utils.doses.due.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const snooze = (d: TimelineDose) => snoozeM.mutate({ patientId, medicationId: d.medicationId, scheduledFor: d.scheduledFor, minutes: 15 });
  return { log, pendingKey, snooze };
}
type PrnMed = { id: number; name: string; strength: string | null; dose: string; maxPerDay: number | null; scheduleType: string; active: boolean };
/** One-tap logging for as-needed (PRN) medicines, with today's count against the daily limit. */
function AsNeededPanel({ patientId, meds, todayDoses }: { patientId: number; meds: PrnMed[]; todayDoses: TimelineDose[] }) {
  const utils = trpc.useUtils();
  const [busy, setBusy] = useState<number | null>(null);
  const m = trpc.doses.logAsNeeded.useMutation({
    onSuccess: (r, v) => {
      const med = meds.find(x => x.id === v.medicationId);
      toast.success(`Logged ${med?.name ?? "dose"}${med?.maxPerDay ? ` · ${r.usedToday} of ${med.maxPerDay} today` : ""}`);
    },
    onError: e => toast.error(e.message),
    onSettled: () => {
      setBusy(null);
      utils.patients.overview.invalidate({ patientId });
      utils.meds.list.invalidate({ patientId });
    },
  });
  const prn = meds.filter(x => x.active && x.scheduleType === "as_needed");
  if (!prn.length) return null;
  return (
    <div className="rx-label p-4 sm:p-6">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xl font-medium">As needed</h2>
        <span className="eyebrow">Tap when a dose is taken</span>
      </div>
      <div className="divide-y">
        {prn.map(med => {
          const used = todayDoses.filter(d => d.medicationId === med.id && (d as { prn?: boolean }).prn && d.status === "taken");
          const atLimit = !!med.maxPerDay && used.length >= med.maxPerDay;
          const last = used.map(d => d.scheduledFor).sort().at(-1);
          return (
            <div key={med.id} className="flex flex-wrap items-center gap-3 py-3">
              <Pill className="h-4 w-4 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <div className="font-medium">
                  {med.name} {med.strength && <span className="font-normal text-muted-foreground">{med.strength}</span>}
                </div>
                <div className="font-mono text-xs text-muted-foreground">
                  {med.dose} · {used.length}
                  {med.maxPerDay ? ` of ${med.maxPerDay}` : ""} today{last ? ` · last ${fmtDate(last, "h:mm a")}` : ""}
                </div>
              </div>
              <Button size="sm" variant={atLimit ? "outline" : "default"} disabled={atLimit || busy === med.id} onClick={() => { setBusy(med.id); m.mutate({ patientId, medicationId: med.id }); }}>
                {busy === med.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                {atLimit ? "Daily limit reached" : "Took a dose"}
              </Button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function Today({ patientId }: { patientId: number }) {
  const q = trpc.patients.overview.useQuery({ patientId }, { refetchInterval: 60_000 });
  const { log, pendingKey, snooze } = useLogDose(patientId);
  const { perm, request } = useNotificationPermission();

  if (q.isLoading) return <PageBody><Loader2 className="h-5 w-5 animate-spin text-primary" /></PageBody>;
  if (q.error || !q.data)
    return (
      <PageBody>
        <p className="text-missed">Couldn't load today's schedule. <Button variant="link" onClick={() => q.refetch()}>Retry</Button></p>
      </PageBody>
    );

  const { patient, todayDoses: allToday, refillNudges, stock, adherence, alerts, today, meds } = q.data;
  const todayDoses = allToday.filter(d => !(d as { prn?: boolean }).prn);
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
              <DoseTimeline doses={todayDoses} onLog={log} onSnooze={snooze} pendingKey={pendingKey} />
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
