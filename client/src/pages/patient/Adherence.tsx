import { PageBody, PageHeader } from "@/components/AppShell";
import { AdherenceBars, Legend, RatePill } from "@/components/care/Adherence";
import { HistoryLedger } from "@/components/care/HistoryLedger";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { Loader2 } from "lucide-react";

export default function Adherence({ patientId }: { patientId: number }) {
  const q = trpc.patients.overview.useQuery({ patientId });
  if (q.isLoading)
    return (
      <PageBody>
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
      </PageBody>
    );
  if (q.error || !q.data)
    return (
      <PageBody>
        <p className="text-missed">
          Couldn't load adherence.{" "}
          <Button variant="link" onClick={() => q.refetch()}>
            Retry
          </Button>
        </p>
      </PageBody>
    );
  const { adherence, history, patient } = q.data;
  const o = adherence.overall;

  return (
    <>
      <PageHeader
        eyebrow="Last 7 days"
        title="Adherence"
        description={`How closely ${patient.name} has kept to the schedule. Skipped doses count against adherence, just like missed ones.`}
      />
      <PageBody className="space-y-8">
        <div className="grid gap-4 sm:grid-cols-4">
          <div className="rx-label p-5">
            <div className="eyebrow">Adherence</div>
            <RatePill rate={o.rate} />
          </div>
          {[
            ["Taken", o.taken, "text-taken"],
            ["Missed", o.missed, "text-missed"],
            ["Skipped", o.skipped, "text-skipped"],
          ].map(([l, v, c]) => (
            <div key={l as string} className="rx-label p-5">
              <div className="eyebrow">{l}</div>
              <div className={`font-display text-2xl font-semibold ${c}`}>
                {v}
              </div>
            </div>
          ))}
        </div>
        <div className="grid gap-8 xl:grid-cols-[1fr_24rem]">
          <div className="rx-label p-5 sm:p-6">
            <h2 className="mb-1 text-xl font-medium">Day by day</h2>
            <HistoryLedger history={history} days={adherence.days} />
          </div>
          <div className="space-y-6">
            <div className="rx-label space-y-4 p-5">
              <h2 className="text-xl font-medium">Taken vs missed</h2>
              <AdherenceBars byDay={adherence.byDay} />
              <Legend />
            </div>
            <div className="rx-label p-5">
              <h2 className="mb-3 text-xl font-medium">By medicine</h2>
              {adherence.byMedication.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No medicines yet.
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {adherence.byMedication.map(m => {
                    const total = m.taken + m.missed + m.skipped;
                    return (
                      <li key={m.medicationId} className="py-3">
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="truncate font-medium">{m.name}</span>
                          <RatePill rate={m.rate} />
                        </div>
                        <div className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-muted">
                          {total > 0 && (
                            <>
                              <div
                                className="bg-taken"
                                style={{ width: `${(m.taken / total) * 100}%` }}
                              />
                              <div
                                className="bg-skipped/70"
                                style={{
                                  width: `${(m.skipped / total) * 100}%`,
                                }}
                              />
                              <div
                                className="bg-missed"
                                style={{
                                  width: `${(m.missed / total) * 100}%`,
                                }}
                              />
                            </>
                          )}
                        </div>
                        <div className="mt-1 font-mono text-xs text-muted-foreground">
                          {m.taken} taken · {m.missed} missed · {m.skipped}{" "}
                          skipped
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <div className="rx-label p-5">
              <h2 className="mb-3 text-xl font-medium">
                As-needed use (7 days)
              </h2>
              {adherence.asNeeded.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No as-needed doses recorded.
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {adherence.asNeeded.map(m => (
                    <li
                      key={m.medicationId}
                      className="flex items-baseline justify-between gap-3 py-3"
                    >
                      <span className="truncate font-medium">{m.name}</span>
                      <span className="font-mono text-sm text-primary">
                        {m.uses} use{m.uses === 1 ? "" : "s"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </PageBody>
    </>
  );
}
