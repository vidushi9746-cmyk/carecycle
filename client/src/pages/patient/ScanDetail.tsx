import { PageBody, PageHeader } from "@/components/AppShell";
import { TimesEditor } from "@/components/care/MedForm";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fmtTime, relative } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import NotFound from "@/pages/NotFound";
import { cn } from "@/lib/utils";
import { DateTime } from "luxon";
import { AlertTriangle, ArrowLeft, CheckCircle2, ExternalLink, Loader2, ScanLine } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Link, useLocation } from "wouter";

type RxMed = {
  name: string;
  strength: string;
  form: string;
  dosePerIntake: number;
  doseUnit: string;
  frequencyText: string;
  suggestedTimes: string[];
  durationDays: number;
  instructions: string;
  purpose: string;
};
type RxResult = { readable: boolean; doctorName: string; prescriptionDate: string; patientNameOnRx: string; medicines: RxMed[]; notes: string; warnings: string[] };
type MedResult = {
  identified: boolean;
  name: string;
  genericName: string;
  strength: string;
  form: string;
  manufacturer: string;
  purpose: string;
  howToTake: string;
  commonSideEffects: string[];
  precautions: string[];
  patientSpecificNotes: string;
  expiryDate: string;
  unitsVisible: number;
  suggestedDoseUnit: string;
};

type Row = RxMed & { include: boolean; stock: number };

function useToday(patientId: number) {
  const p = trpc.patients.get.useQuery({ patientId });
  const tz = p.data?.timezone ?? "UTC";
  return DateTime.now().setZone(tz).toISODate()!;
}

function endDateFor(start: string, days: number) {
  return days > 0 ? DateTime.fromISO(start).plus({ days: days - 1 }).toISODate()! : null;
}

function PrescriptionReview({ patientId, scanId, result, created }: { patientId: number; scanId: number; result: RxResult; created: number }) {
  const today = useToday(patientId);
  const utils = trpc.useUtils();
  const [, navigate] = useLocation();
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    setRows(
      result.medicines.map(m => ({
        ...m,
        include: true,
        stock: m.durationDays > 0 ? Math.ceil(m.dosePerIntake * Math.max(1, m.suggestedTimes.length) * m.durationDays) : 0,
      }))
    );
  }, [result]);
  const set = (i: number, patch: Partial<Row>) => setRows(r => r.map((row, idx) => (idx === i ? { ...row, ...patch } : row)));

  const bulk = trpc.meds.bulkCreate.useMutation({
    onSuccess: list => {
      utils.meds.list.invalidate({ patientId });
      utils.patients.overview.invalidate({ patientId });
      utils.patients.list.invalidate();
      utils.scans.get.invalidate({ patientId, scanId });
      toast.success(`${list.length} medicine${list.length === 1 ? "" : "s"} scheduled`);
      navigate(`/p/${patientId}`);
    },
    onError: e => toast.error(e.message),
  });

  const chosen = rows.filter(r => r.include && r.name.trim());
  const submit = () =>
    bulk.mutate({
      patientId,
      items: chosen.map(r => ({
        name: r.name.trim(),
        strength: r.strength || null,
        form: r.form || null,
        dosePerIntake: r.dosePerIntake > 0 ? r.dosePerIntake : 1,
        doseUnit: r.doseUnit || "tablet",
        times: r.suggestedTimes,
        instructions: r.instructions || null,
        purpose: r.purpose ? r.purpose.slice(0, 255) : null,
        startDate: today,
        endDate: endDateFor(today, r.durationDays),
        stockQuantity: Math.max(0, r.stock || 0),
        sourceScanId: scanId,
      })),
    });

  if (!result.readable || !result.medicines.length) {
    return (
      <div className="rx-label p-6">
        <AlertTriangle className="mb-2 h-5 w-5 text-due" />
        <h2 className="text-xl font-medium">We couldn't find medicines on this page</h2>
        <p className="mt-1 text-muted-foreground">{result.notes || "Try a sharper, well-lit photo with the whole prescription in frame."}</p>
        <Button className="mt-4" asChild><Link href={`/p/${patientId}/scan`}><ScanLine className="h-4 w-4" /> Scan again</Link></Button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="rx-label grid gap-3 p-5 text-sm sm:grid-cols-3">
        <div><div className="eyebrow">Prescriber</div>{result.doctorName || "—"}</div>
        <div><div className="eyebrow">Date</div>{result.prescriptionDate || "—"}</div>
        <div><div className="eyebrow">Name on Rx</div>{result.patientNameOnRx || "—"}</div>
        {result.notes && <div className="sm:col-span-3"><div className="eyebrow">Notes</div>{result.notes}</div>}
      </div>

      {result.warnings?.length > 0 && (
        <div className="space-y-1.5 rounded-md border border-missed/40 bg-[color-mix(in_oklab,var(--missed)_6%,var(--card))] p-4 text-sm">
          <div className="flex items-center gap-2 font-semibold text-missed"><AlertTriangle className="h-4 w-4" /> Double-check before scheduling</div>
          <ul className="list-disc space-y-0.5 pl-5">
            {result.warnings.map(w => <li key={w}>{w}</li>)}
          </ul>
        </div>
      )}

      {created > 0 && (
        <div className="flex items-center gap-2 rounded-md border border-taken/40 bg-taken/5 px-4 py-3 text-sm text-taken">
          <CheckCircle2 className="h-4 w-4" /> {created} medicine{created === 1 ? " was" : "s were"} already created from this scan. Adding again will create duplicates.
        </div>
      )}

      <div className="space-y-4">
        {rows.map((r, i) => (
          <div key={i} className={cn("rx-label space-y-4 p-5", !r.include && "opacity-55")}>
            <div className="flex items-start gap-3">
              <Checkbox checked={r.include} onCheckedChange={v => set(i, { include: !!v })} className="mt-2" aria-label="Include" />
              <div className="grid flex-1 gap-3 sm:grid-cols-[1fr_8rem]">
                <div className="space-y-1">
                  <Label className="eyebrow">Medicine</Label>
                  <Input value={r.name} onChange={e => set(i, { name: e.target.value })} className="font-display text-lg" />
                </div>
                <div className="space-y-1">
                  <Label className="eyebrow">Strength</Label>
                  <Input value={r.strength} onChange={e => set(i, { strength: e.target.value })} />
                </div>
              </div>
            </div>
            <div className="pl-7 text-sm text-muted-foreground">
              Written as <span className="font-medium text-ink">{r.frequencyText || "—"}</span>
              {r.purpose && <> · usually for {r.purpose.toLowerCase()}</>}
            </div>
            <div className="grid gap-3 pl-7 sm:grid-cols-4">
              <div className="space-y-1">
                <Label className="eyebrow">Per dose</Label>
                <Input type="number" min={0.25} step={0.25} value={r.dosePerIntake} onChange={e => set(i, { dosePerIntake: Number(e.target.value) })} />
              </div>
              <div className="space-y-1">
                <Label className="eyebrow">Unit</Label>
                <Input value={r.doseUnit} onChange={e => set(i, { doseUnit: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label className="eyebrow">Days (0 = ongoing)</Label>
                <Input type="number" min={0} value={r.durationDays} onChange={e => set(i, { durationDays: Number(e.target.value) })} />
              </div>
              <div className="space-y-1">
                <Label className="eyebrow">Stock on hand</Label>
                <Input type="number" min={0} value={r.stock} onChange={e => set(i, { stock: Number(e.target.value) })} />
              </div>
            </div>
            <div className="space-y-1 pl-7">
              <Label className="eyebrow">Instructions</Label>
              <Input value={r.instructions} onChange={e => set(i, { instructions: e.target.value })} placeholder="After food" />
            </div>
            <div className="space-y-1.5 pl-7">
              <Label className="eyebrow">Reminder times</Label>
              <TimesEditor value={r.suggestedTimes} onChange={v => set(i, { suggestedTimes: v })} />
              {r.suggestedTimes.length === 0 && <p className="text-xs text-due">As-needed medicines won't get reminders. Add a time if it should be taken regularly.</p>}
            </div>
          </div>
        ))}
      </div>

      <div className="sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card/95 p-4 shadow-lg backdrop-blur lg:bottom-4">
        <p className="text-sm text-muted-foreground">
          Check each medicine against the paper before scheduling.
        </p>
        <Button size="lg" disabled={!chosen.length || bulk.isPending} onClick={submit}>
          {bulk.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          Schedule {chosen.length} medicine{chosen.length === 1 ? "" : "s"}
        </Button>
      </div>
    </div>
  );
}

function MedicineReview({ patientId, scanId, result, created }: { patientId: number; scanId: number; result: MedResult; created: number }) {
  const today = useToday(patientId);
  const utils = trpc.useUtils();
  const [, navigate] = useLocation();
  const [times, setTimes] = useState<string[]>(["09:00"]);
  const [dose, setDose] = useState(1);
  const [unit, setUnit] = useState(result.suggestedDoseUnit || "tablet");
  const [stock, setStock] = useState(result.unitsVisible || 0);
  const [instructions, setInstructions] = useState("");
  const add = trpc.scans.addFromMedicineScan.useMutation({
    onSuccess: m => {
      utils.meds.list.invalidate({ patientId });
      utils.patients.overview.invalidate({ patientId });
      utils.scans.get.invalidate({ patientId, scanId });
      toast.success(`${m.name} added to the cabinet`);
      navigate(`/p/${patientId}/cabinet`);
    },
    onError: e => toast.error(e.message),
  });

  if (!result.identified) {
    return (
      <div className="rx-label p-6">
        <AlertTriangle className="mb-2 h-5 w-5 text-due" />
        <h2 className="text-xl font-medium">We couldn't identify this medicine</h2>
        <p className="mt-1 text-muted-foreground">{result.purpose || "Try a closer photo of the printed name on the strip or box."}</p>
        <Button className="mt-4" asChild><Link href={`/p/${patientId}/scan`}><ScanLine className="h-4 w-4" /> Scan again</Link></Button>
      </div>
    );
  }

  const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <div>
      <div className="eyebrow mb-1">{title}</div>
      <div className="leading-relaxed">{children}</div>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="rx-label space-y-5 p-6">
        <div>
          <div className="eyebrow">{[result.form, result.manufacturer].filter(Boolean).join(" · ") || "Identified"}</div>
          <h2 className="text-3xl font-medium">{result.name} {result.strength && <span className="text-xl text-muted-foreground">{result.strength}</span>}</h2>
          {result.genericName && <div className="text-muted-foreground">{result.genericName}</div>}
        </div>
        <div className="perforation" />
        {result.patientSpecificNotes && (
          <div className="flex gap-2 rounded-md border border-missed/40 bg-[color-mix(in_oklab,var(--missed)_6%,var(--card))] p-3 text-sm">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-missed" />
            <span>{result.patientSpecificNotes}</span>
          </div>
        )}
        <Section title="What it's for">{result.purpose}</Section>
        <Section title="How to take it">{result.howToTake}</Section>
        <div className="grid gap-5 sm:grid-cols-2">
          <Section title="Common side effects">
            <ul className="list-disc pl-5">{result.commonSideEffects.map(s => <li key={s}>{s}</li>)}</ul>
          </Section>
          <Section title="Precautions">
            <ul className="list-disc pl-5">{result.precautions.map(s => <li key={s}>{s}</li>)}</ul>
          </Section>
        </div>
        {result.expiryDate && <Section title="Expiry">{result.expiryDate}</Section>}
        <p className="text-xs text-muted-foreground">Follow the prescriber's directions where they differ from this general guidance.</p>
      </div>

      <div className="rx-label space-y-4 p-6">
        <h3 className="text-xl font-medium">Add to the cabinet</h3>
        {created > 0 && <p className="text-sm text-taken">Already added from this scan.</p>}
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1"><Label className="eyebrow">Per dose</Label><Input type="number" min={0.25} step={0.25} value={dose} onChange={e => setDose(Number(e.target.value))} /></div>
          <div className="space-y-1"><Label className="eyebrow">Unit</Label><Input value={unit} onChange={e => setUnit(e.target.value)} /></div>
          <div className="space-y-1"><Label className="eyebrow">Stock on hand</Label><Input type="number" min={0} value={stock} onChange={e => setStock(Number(e.target.value))} /></div>
        </div>
        <div className="space-y-1"><Label className="eyebrow">Instructions</Label><Input value={instructions} onChange={e => setInstructions(e.target.value)} placeholder="After food" /></div>
        <div className="space-y-1.5"><Label className="eyebrow">Reminder times</Label><TimesEditor value={times} onChange={setTimes} /></div>
        <Button
          disabled={add.isPending}
          onClick={() =>
            add.mutate({
              patientId,
              scanId,
              data: {
                name: result.name.slice(0, 160),
                strength: result.strength || null,
                form: result.form || null,
                dosePerIntake: dose > 0 ? dose : 1,
                doseUnit: unit || "tablet",
                times,
                instructions: instructions || null,
                startDate: today,
                stockQuantity: Math.max(0, stock),
              },
            })
          }
        >
          {add.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Add with {times.length ? times.map(fmtTime).join(", ") : "no"} reminders
        </Button>
      </div>
    </div>
  );
}

export default function ScanDetail({ patientId, sub }: { patientId: number; sub?: string }) {
  const scanId = Number(sub);
  const q = trpc.scans.get.useQuery({ patientId, scanId }, { enabled: Number.isInteger(scanId), retry: false });
  if (!Number.isInteger(scanId)) return <NotFound />;
  if (q.isLoading) return <PageBody><Loader2 className="h-5 w-5 animate-spin text-primary" /></PageBody>;
  if (q.error?.data?.code === "NOT_FOUND") return <NotFound />;
  if (q.error || !q.data)
    return <PageBody><p className="text-missed">Couldn't load this scan. <Button variant="link" onClick={() => q.refetch()}>Retry</Button></p></PageBody>;

  const { scan, createdMeds } = q.data;
  return (
    <>
      <PageHeader
        eyebrow={`Scan archive · ${relative(scan.createdAt)}`}
        title={scan.kind === "prescription" ? "Review the prescription" : "About this medicine"}
      >
        <Button variant="ghost" asChild>
          <Link href={`/p/${patientId}/scan`}><ArrowLeft className="h-4 w-4" /> All scans</Link>
        </Button>
      </PageHeader>
      <PageBody className="grid gap-8 lg:grid-cols-[minmax(0,22rem)_1fr]">
        <div className="space-y-3 lg:sticky lg:top-6 lg:self-start">
          <div className="rx-label overflow-hidden p-2">
            {scan.mimeType === "application/pdf" ? (
              <a href={scan.fileUrl} target="_blank" rel="noreferrer" className="flex h-48 items-center justify-center gap-2 text-primary">
                Open PDF <ExternalLink className="h-4 w-4" />
              </a>
            ) : (
              <a href={scan.fileUrl} target="_blank" rel="noreferrer">
                <img src={scan.fileUrl} alt="Uploaded scan" className="max-h-[70vh] w-full rounded object-contain" />
              </a>
            )}
          </div>
          {createdMeds.length > 0 && (
            <div className="rounded-md border bg-card/70 p-3 text-sm">
              <div className="eyebrow mb-1.5">Created from this scan</div>
              <ul className="space-y-0.5">
                {createdMeds.map(m => <li key={m.id}>{m.name} {m.strength}</li>)}
              </ul>
            </div>
          )}
        </div>
        <div className="min-w-0">
          {scan.status === "failed" || !scan.result ? (
            <div className="rx-label p-6">
              <AlertTriangle className="mb-2 h-5 w-5 text-missed" />
              <h2 className="text-xl font-medium">This scan couldn't be read</h2>
              <p className="mt-1 text-muted-foreground">{scan.error || "Please try another photo."}</p>
              <Button className="mt-4" asChild><Link href={`/p/${patientId}/scan`}>Try again</Link></Button>
            </div>
          ) : scan.kind === "prescription" ? (
            <PrescriptionReview patientId={patientId} scanId={scan.id} result={scan.result as RxResult} created={createdMeds.length} />
          ) : (
            <MedicineReview patientId={patientId} scanId={scan.id} result={scan.result as MedResult} created={createdMeds.length} />
          )}
        </div>
      </PageBody>
    </>
  );
}
