import { Logo } from "@/components/brand/Logo";
import { AdherenceBars, Legend, RatePill, RefillNudge, SupplyGauge } from "@/components/care/Adherence";
import { DoseTimeline } from "@/components/care/DoseTimeline";
import { HistoryLedger } from "@/components/care/HistoryLedger";
import { Button } from "@/components/ui/button";
import { fmtDate } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import NotFound from "@/pages/NotFound";
import { DateTime } from "luxon";
import { Loader2, RefreshCw } from "lucide-react";
import { useEffect } from "react";
import { useParams } from "wouter";

export default function Status() {
  const { token } = useParams<{ token: string }>();
  const q = trpc.share.status.useQuery({ token }, { retry: false, refetchInterval: 60_000 });

  useEffect(() => {
    if (q.data) document.title = `${q.data.patient.name} · medicine status · Dosewise`;
  }, [q.data]);

  if (q.isLoading)
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  if (q.error?.data?.code === "NOT_FOUND" || q.error?.data?.code === "BAD_REQUEST") return <NotFound />;
  if (q.error || !q.data)
    return (
      <div className="grid min-h-screen place-items-center">
        <Button variant="outline" onClick={() => q.refetch()}>
          <RefreshCw className="h-4 w-4" /> Couldn't load — retry
        </Button>
      </div>
    );

  const d = q.data;
  const taken = d.todayDoses.filter(x => x.status === "taken").length;
  const missed = d.todayDoses.filter(x => x.status === "missed").length;
  const localNow = DateTime.now().setZone(d.patient.timezone);

  return (
    <div className="min-h-screen">
      <header className="border-b bg-card/60">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
          <Logo />
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="h-2 w-2 animate-pulse rounded-full bg-taken" /> Live · updated {DateTime.fromMillis(q.dataUpdatedAt).toFormat("h:mm a")}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-8 px-5 py-8">
        <div>
          <div className="eyebrow">Medicine status · {fmtDate(d.today, "cccc d LLLL")} · {localNow.toFormat("h:mm a")} their time</div>
          <h1 className="mt-1 text-4xl font-medium">{d.patient.name}</h1>
          <p className="mt-2 text-lg text-ink/75">
            {d.todayDoses.length === 0
              ? "No doses scheduled today."
              : `${taken} of ${d.todayDoses.length} doses taken today${missed ? ` · ${missed} missed` : ""}.`}
          </p>
        </div>

        {d.refillNudges.length > 0 && (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {d.refillNudges.map(s => (
              <RefillNudge key={s.medicationId} s={s} />
            ))}
          </div>
        )}

        <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
          <section className="rx-label ledger-lines p-4 sm:p-6">
            <h2 className="mb-2 text-xl font-medium">Today</h2>
            {d.todayDoses.length ? <DoseTimeline doses={d.todayDoses} readOnly /> : <p className="py-6 text-muted-foreground">Nothing scheduled.</p>}
            <p className="mt-2 text-xs text-muted-foreground">Doses are marked missed if not logged within {d.patient.graceMinutes} minutes.</p>
          </section>
          <aside className="space-y-6">
            <div className="rx-label space-y-4 p-5">
              <div>
                <div className="eyebrow">7-day adherence</div>
                <RatePill rate={d.adherence.overall.rate} />
              </div>
              <AdherenceBars byDay={d.adherence.byDay} />
              <Legend />
            </div>
            {d.stock.length > 0 && (
              <div className="rx-label space-y-4 p-5">
                <div className="eyebrow">Supply on hand</div>
                {d.stock.map(s => (
                  <SupplyGauge key={s.medicationId} s={s} />
                ))}
              </div>
            )}
          </aside>
        </div>

        <section className="rx-label p-5 sm:p-6">
          <h2 className="mb-1 text-xl font-medium">Last 7 days</h2>
          <HistoryLedger history={d.history} days={d.adherence.days} />
        </section>

        <p className="pb-6 text-center text-xs text-muted-foreground">
          Shared privately by {d.patient.name}'s caregiver through Dosewise. This page is read-only.
        </p>
      </main>
    </div>
  );
}
