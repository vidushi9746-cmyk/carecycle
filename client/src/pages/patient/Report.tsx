import { PageBody, PageHeader } from "@/components/AppShell";
import { RatePill } from "@/components/care/Adherence";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fmtDate, fmtTime } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { DateTime } from "luxon";
import { Loader2, Printer } from "lucide-react";
import { useEffect, useState } from "react";

function Stat({ label, value, className = "" }: { label: string; value: string | number; className?: string }) {
  return <div className="rx-label p-4"><div className="eyebrow">{label}</div><div className={`mt-1 font-display text-2xl font-semibold ${className}`}>{value}</div></div>;
}

function PatternBars({ items }: { items: { label: string; taken: number; missed: number; skipped: number }[] }) {
  const max = Math.max(1, ...items.map(item => item.taken + item.missed + item.skipped));
  return (
    <div className="space-y-3">
      {items.map(item => {
        const total = item.taken + item.missed + item.skipped;
        const width = total ? (total / max) * 100 : 0;
        const missedWidth = total ? (item.missed / total) * 100 : 0;
        return (
          <div key={item.label} className="grid grid-cols-[7rem_1fr_auto] items-center gap-3 text-sm">
            <span className="truncate">{item.label}</span>
            <div className="h-3 overflow-hidden rounded-full bg-muted" aria-label={`${item.missed} missed of ${total}`}>
              <div className="h-full rounded-full bg-missed/80" style={{ width: `${width}%` }}>
                <div className="h-full bg-missed" style={{ width: `${missedWidth}%` }} />
              </div>
            </div>
            <span className="font-mono text-xs text-muted-foreground">{item.missed} missed</span>
          </div>
        );
      })}
    </div>
  );
}

function Value({ children }: { children: string | number | null | undefined }) {
  return <>{children === null || children === undefined || children === "" ? "Not recorded" : children}</>;
}

export default function Report({ patientId }: { patientId: number }) {
  const [days, setDays] = useState(30);
  const q = trpc.patients.report.useQuery({ patientId, days });
  const report = q.data;

  useEffect(() => {
    if (report) document.title = `${report.patient.name} · medication report · CareCycle`;
  }, [report]);

  if (q.isLoading || !report) {
    if (q.error) return <PageBody><p className="text-missed">Couldn't load this report. <Button variant="link" onClick={() => q.refetch()}>Retry</Button></p></PageBody>;
    return <PageBody><Loader2 className="h-5 w-5 animate-spin text-primary" /></PageBody>;
  }

  const formatGenerated = DateTime.fromISO(report.generatedAt ?? new Date().toISOString()).toFormat("d LLL yyyy, h:mm a");
  const overall = report.overall;
  const rangeLabel = `${fmtDate(report.from, "d LLL yyyy")} – ${fmtDate(report.to, "d LLL yyyy")}`;

  return (
    <div className="report-print-root bg-background print:bg-white">
      <style>{`@media print {
        @page { margin: 0.55in; }
        body { background: #fff !important; color: #111 !important; }
        .report-print-root { background: #fff !important; }
        .report-section, .report-stat-grid { break-inside: avoid; }
        table { break-inside: auto; }
        tr { break-inside: avoid; }
        .report-page-break { break-before: page; }
      }`}</style>
      <PageHeader
        eyebrow="Doctor visit report"
        title="Medication & adherence report"
        description={`${report.patient.name} · ${rangeLabel}`}
      >
        <div className="flex items-center gap-2 print:hidden">
          <Select value={String(days)} onValueChange={value => setDays(Number(value))}>
            <SelectTrigger className="w-[9rem]" aria-label="Report date range"><SelectValue /></SelectTrigger>
            <SelectContent>
              {[14, 30, 60, 90].map(option => <SelectItem key={option} value={String(option)}>{option} days</SelectItem>)}
            </SelectContent>
          </Select>
          <Button type="button" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print / Save as PDF</Button>
        </div>
      </PageHeader>

      <PageBody className="report-document max-w-[90rem] space-y-8 pb-12">
        <section className="report-section rx-label p-5 sm:p-7">
          <div className="grid gap-6 md:grid-cols-[1.2fr_1fr_1fr]">
            <div><div className="eyebrow">Patient</div><h2 className="mt-1 text-2xl font-medium">{report.patient.name}</h2><p className="mt-1 text-sm text-muted-foreground">Age: <Value>{report.patient.age}</Value></p></div>
            <div><div className="eyebrow">Conditions</div><p className="mt-2 whitespace-pre-wrap text-sm"><Value>{report.patient.conditions}</Value></p></div>
            <div><div className="eyebrow">Allergies</div><p className="mt-2 whitespace-pre-wrap text-sm"><Value>{report.patient.allergies}</Value></p></div>
          </div>
          <div className="perforation my-6" />
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm"><span><span className="eyebrow mr-2">Period</span>{rangeLabel}</span><span className="font-mono text-xs text-muted-foreground">Timezone: {report.patient.timezone}</span></div>
        </section>

        <section className="report-section">
          <div className="mb-4 flex items-end justify-between gap-4"><div><div className="eyebrow">At a glance</div><h2 className="mt-1 text-2xl font-medium">Adherence summary</h2></div><RatePill rate={overall.rate} /></div>
          <div className="report-stat-grid grid gap-3 sm:grid-cols-4"><Stat label="Taken" value={overall.taken} className="text-taken" /><Stat label="Missed" value={overall.missed} className="text-missed" /><Stat label="Skipped" value={overall.skipped} className="text-skipped" /><Stat label="Pending" value={overall.pending} className="text-due" /></div>
        </section>

        <section className="report-section rx-label p-5 sm:p-7">
          <div className="eyebrow">By medicine</div>
          <h2 className="mt-1 text-xl font-medium">Per-medicine adherence</h2>
          {report.byMedication.length ? (
            <div className="mt-5 space-y-4">
              {report.byMedication.map(medicine => {
                const total = medicine.taken + medicine.missed + medicine.skipped;
                return (
                  <div key={medicine.medicationId} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_2fr] sm:items-center">
                    <span className="font-medium">{medicine.name}</span>
                    <RatePill rate={medicine.rate} />
                    <div>
                      <div className="flex h-2 overflow-hidden rounded-full bg-muted" aria-label={`${medicine.name}: ${medicine.taken} taken, ${medicine.missed} missed, ${medicine.skipped} skipped`}>
                        {total > 0 && <><div className="bg-taken" style={{ width: `${(medicine.taken / total) * 100}%` }} /><div className="bg-skipped/70" style={{ width: `${(medicine.skipped / total) * 100}%` }} /><div className="bg-missed" style={{ width: `${(medicine.missed / total) * 100}%` }} /></>}
                      </div>
                      <div className="mt-1 font-mono text-xs text-muted-foreground">{medicine.taken} taken · {medicine.missed} missed · {medicine.skipped} skipped</div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : <p className="mt-4 text-sm text-muted-foreground">No scheduled medicines were resolved in this period.</p>}
        </section>

        <section className="report-section rx-label overflow-hidden p-5 sm:p-7">
          <div className="mb-5"><div className="eyebrow">Current regimen</div><h2 className="mt-1 text-2xl font-medium">Medicines</h2></div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[62rem] border-collapse text-left text-sm">
              <thead><tr className="border-b border-primary/25 font-mono text-[0.68rem] uppercase tracking-wider text-muted-foreground">{["Medicine / strength", "Dose", "Schedule", "Instructions / purpose", "Start · end", "Taper steps", "Stock / run-out"].map(heading => <th key={heading} className="px-2 pb-3 pr-4 font-medium">{heading}</th>)}</tr></thead>
              <tbody className="divide-y divide-border">
                {report.medicines.map(medicine => (
                  <tr key={medicine.id}>
                    <td className="px-2 py-4 pr-4 align-top"><div className="font-medium">{medicine.name}</div><div className="text-xs text-muted-foreground"><Value>{medicine.strength}</Value>{medicine.form ? ` · ${medicine.form}` : ""}</div></td>
                    <td className="px-2 py-4 pr-4 align-top font-mono text-xs">{medicine.dose}</td>
                    <td className="px-2 py-4 pr-4 align-top">{medicine.schedule}</td>
                    <td className="max-w-[15rem] px-2 py-4 pr-4 align-top"><div><Value>{medicine.instructions}</Value></div><div className="mt-1 text-xs text-muted-foreground"><Value>{medicine.purpose}</Value></div></td>
                    <td className="px-2 py-4 pr-4 align-top font-mono text-xs">{medicine.startDate ? fmtDate(medicine.startDate, "d LLL yy") : "—"}<br />{medicine.endDate ? fmtDate(medicine.endDate, "d LLL yy") : "ongoing"}</td>
                    <td className="px-2 py-4 pr-4 align-top text-xs">{medicine.taperSteps.length ? medicine.taperSteps.map(step => <div key={step.startDate}>{fmtDate(step.startDate, "d LLL")}: {step.dosePerIntake}</div>) : "None"}</td>
                    <td className="px-2 py-4 align-top text-xs"><div>{medicine.stock.stock} {medicine.stock.unit} on hand</div><div className={medicine.stock.empty ? "text-missed" : "text-muted-foreground"}>{medicine.stock.runOutDate ? `Runs out ${fmtDate(medicine.stock.runOutDate, "d LLL yyyy")}` : medicine.stock.asNeeded ? "As-needed supply" : "Run-out not estimated"}</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!report.medicines.length && <p className="text-sm text-muted-foreground">No medicines were active or recorded in this period.</p>}
        </section>

        <section className="report-section grid gap-8 lg:grid-cols-2">
          <div className="rx-label p-5 sm:p-7"><div className="eyebrow">Missed-dose patterns</div><h2 className="mt-1 mb-5 text-xl font-medium">By time of day</h2>{report.byTimeOfDay.length ? <PatternBars items={report.byTimeOfDay} /> : <p className="text-sm text-muted-foreground">No resolved scheduled doses.</p>}</div>
          <div className="rx-label p-5 sm:p-7"><div className="eyebrow">Missed-dose patterns</div><h2 className="mt-1 mb-5 text-xl font-medium">By weekday</h2><PatternBars items={report.byWeekday.map(item => ({ label: item.label, taken: item.taken, missed: item.missed, skipped: item.skipped }))} /></div>
        </section>

        <section className="report-section grid gap-8 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="rx-label p-5 sm:p-7"><div className="eyebrow">Recent exceptions</div><h2 className="mt-1 text-xl font-medium">Missed doses</h2>{report.missed.length ? <ul className="mt-4 divide-y divide-border">{report.missed.map((miss, index) => <li key={`${miss.localDate}-${miss.time}-${miss.medicationName}-${index}`} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"><span><strong>{miss.medicationName}</strong> <span className="text-muted-foreground">· {fmtDate(miss.localDate, "d LLL yyyy")} at {fmtTime(miss.time)}</span></span><span className={miss.ack ? "stamp text-taken" : "stamp text-missed"}>{miss.ack ? `Acknowledged by ${miss.ack.name}` : "Not acknowledged"}</span></li>)}</ul> : <p className="mt-4 text-sm text-muted-foreground">No missed doses in this period.</p>}</div>
          <div className="rx-label p-5 sm:p-7"><div className="eyebrow">Flexible medicines</div><h2 className="mt-1 text-xl font-medium">As-needed use</h2>{report.asNeeded.length ? <ul className="mt-4 divide-y divide-border">{report.asNeeded.map(item => <li key={item.medicationId} className="flex items-center justify-between gap-3 py-3"><span>{item.name}</span><span className="font-mono text-sm text-primary">{item.uses} use{item.uses === 1 ? "" : "s"}</span></li>)}</ul> : <p className="mt-4 text-sm text-muted-foreground">No as-needed use recorded.</p>}</div>
        </section>

        {report.safety && <section className="report-section rounded-md border border-due/40 bg-due/5 p-5 sm:p-7"><div className="eyebrow text-due">Safety review</div><h2 className="mt-1 text-xl font-medium">Findings to discuss</h2><p className="mt-2 text-sm">{report.safety.summary}</p>{report.safety.findings.length ? <ul className="mt-5 space-y-4">{report.safety.findings.map((finding, index) => <li key={`${finding.title}-${index}`} className="border-l-2 border-due/60 pl-4"><div className="font-medium">{finding.title}</div><div className="mt-1 text-sm text-muted-foreground">{finding.detail}</div>{finding.medicines.length > 0 && <div className="mt-1 font-mono text-xs text-due">Medicines: {finding.medicines.join(", ")}</div>}</li>)}</ul> : <p className="mt-4 text-sm text-muted-foreground">No findings were recorded.</p>}<p className="mt-6 border-t border-due/20 pt-4 text-xs font-medium text-due">Informational only — confirm with a doctor or pharmacist</p></section>}

        <footer className="border-t border-border pt-5 text-center font-mono text-xs text-muted-foreground">Generated by CareCycle on {formatGenerated}</footer>
      </PageBody>
    </div>
  );
}
