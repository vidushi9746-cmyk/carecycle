import { PageBody, PageHeader } from "@/components/AppShell";
import { SupplyGauge } from "@/components/care/Adherence";
import {
  MedFormDialog,
  draftToPayload,
  type MedDraft,
} from "@/components/care/MedForm";
import { SafetyPanel } from "@/components/care/Safety";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { fmtDate, fmtQty } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import {
  FileImage,
  Loader2,
  PackagePlus,
  Pause,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Streamdown } from "streamdown";
import { Link } from "wouter";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../../server/routers";

const EMPTY = "/manus-storage/async-images/u5mQMKG6v7INQGgqqpBAyG/image-2.webp";

type Med = inferRouterOutputs<AppRouter>["meds"]["list"][number];

type CabinetRefresh = () => void;

function medToDraft(m: Med): MedDraft {
  return {
    name: m.name,
    strength: m.strength ?? "",
    form: m.form ?? "",
    dosePerIntake: Number(m.dosePerIntake),
    doseUnit: m.doseUnit,
    times: m.times,
    scheduleType: m.scheduleType,
    intervalDays: m.intervalDays,
    weekdays: m.weekdays ?? [],
    taperSteps: m.taperSteps ?? [],
    maxPerDay: m.maxPerDay ?? null,
    packSize:
      m.packSize === null || m.packSize === undefined
        ? null
        : Number(m.packSize),
    instructions: m.instructions ?? "",
    purpose: m.purpose ?? "",
    startDate: m.startDate ?? "",
    endDate: m.endDate ?? "",
    stockQuantity: Number(m.stockQuantity),
    refillThresholdDays: m.refillThresholdDays,
    active: m.active,
  };
}

function RefillButton({
  med,
  patientId,
  onChanged,
}: {
  med: Med;
  patientId: number;
  onChanged: CabinetRefresh;
}) {
  const [qty, setQty] = useState(30);
  const [open, setOpen] = useState(false);
  const refill = trpc.meds.refill.useMutation({
    onSuccess: result => {
      onChanged();
      toast.success(`+${fmtQty(result.added)} added to ${med.name}`);
      setOpen(false);
    },
    onError: e => toast.error(e.message),
  });
  const add = () =>
    refill.mutate({
      patientId,
      medicationId: med.id,
      ...(med.stockInfo.packSize ? {} : { quantity: qty }),
    });

  if (med.stockInfo.packSize) {
    return (
      <Button
        size="sm"
        variant="outline"
        disabled={refill.isPending}
        onClick={add}
      >
        {refill.isPending ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <PackagePlus className="h-4 w-4" />
        )}{" "}
        Refilled
      </Button>
    );
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button size="sm" variant="outline">
          <PackagePlus className="h-4 w-4" /> Refilled
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 space-y-3 bg-card">
        <div className="text-sm font-medium">How many units were added?</div>
        <Input
          type="number"
          min={0.25}
          step={0.25}
          value={qty}
          onChange={e => setQty(Number(e.target.value))}
        />
        <Button
          className="w-full"
          size="sm"
          disabled={refill.isPending || qty <= 0}
          onClick={add}
        >
          {refill.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Add
          to stock
        </Button>
      </PopoverContent>
    </Popover>
  );
}

function MedLabel({
  med,
  patientId,
  onChanged,
  onEdit,
  onDelete,
}: {
  med: Med;
  patientId: number;
  onChanged: CabinetRefresh;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const utils = trpc.useUtils();
  const [showInfo, setShowInfo] = useState(false);
  const refresh = () => onChanged();
  const toggle = trpc.meds.update.useMutation({
    onSuccess: refresh,
    onError: e => toast.error(e.message),
  });
  const explain = trpc.meds.explain.useMutation({
    onSuccess: () => {
      refresh();
      setShowInfo(true);
    },
    onError: e => toast.error(e.message),
  });
  const asNeeded = trpc.doses.logAsNeeded.useMutation({
    onSuccess: result => {
      refresh();
      utils.doses.due.invalidate();
      toast.success(
        `Dose recorded${result.usedToday ? ` · ${result.usedToday} today` : ""}`
      );
    },
    onError: e => toast.error(e.message),
  });
  const s = med.stockInfo;

  return (
    <article
      className={cn("rx-label flex flex-col p-5", !med.active && "opacity-70")}
    >
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="eyebrow">
            {med.form || "Medicine"}
            {!med.active && " · paused"}
          </div>
          <h3 className="mt-0.5 truncate text-[1.35rem] font-medium leading-tight">
            {med.name}
          </h3>
          {med.strength && (
            <div className="text-sm text-muted-foreground">{med.strength}</div>
          )}
        </div>
        <span className="font-display text-lg italic text-primary">℞</span>
      </header>
      <div className="perforation my-3.5" />
      <dl className="grid grid-cols-[5.5rem_1fr] gap-y-1.5 text-sm">
        <dt className="text-muted-foreground">Dose</dt>
        <dd>
          {fmtQty(med.dosePerIntake)} {med.doseUnit}
          {med.instructions && (
            <span className="text-muted-foreground"> · {med.instructions}</span>
          )}
        </dd>
        <dt className="text-muted-foreground">Schedule</dt>
        <dd>{med.scheduleText}</dd>
        {med.maxPerDay && (
          <>
            <dt className="text-muted-foreground">Daily limit</dt>
            <dd>
              Up to {med.maxPerDay} dose{med.maxPerDay === 1 ? "" : "s"}
            </dd>
          </>
        )}
        {med.purpose && (
          <>
            <dt className="text-muted-foreground">For</dt>
            <dd>{med.purpose}</dd>
          </>
        )}
        {(med.startDate || med.endDate) && (
          <>
            <dt className="text-muted-foreground">Course</dt>
            <dd>
              {med.startDate ?? "—"} → {med.endDate ?? "ongoing"}
            </dd>
          </>
        )}
      </dl>
      <div className="mt-4">
        <SupplyGauge s={s} />
        {!s.asNeeded && (
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span>Runs out ~{s.runOutDate ? fmtDate(s.runOutDate) : "—"}</span>
            <span>Refill by {s.refillBy ? fmtDate(s.refillBy) : "—"}</span>
          </div>
        )}
        {(s.low || s.empty) && (
          <p
            className={cn(
              "mt-1.5 text-xs font-medium",
              s.empty ? "text-missed" : "text-due"
            )}
          >
            {s.empty ? "Out of stock — refill now" : "Refill soon"}
          </p>
        )}
      </div>
      {showInfo && med.aiSummary && (
        <div className="prose prose-sm mt-4 max-w-none rounded-md bg-muted/50 p-3 text-ink/85">
          <Streamdown>{med.aiSummary}</Streamdown>
        </div>
      )}
      <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-4">
        <RefillButton med={med} patientId={patientId} onChanged={onChanged} />
        {med.scheduleType === "as_needed" && (
          <Button
            size="sm"
            onClick={() => asNeeded.mutate({ patientId, medicationId: med.id })}
            disabled={asNeeded.isPending || s.empty}
          >
            {asNeeded.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}{" "}
            Took a dose
          </Button>
        )}
        {med.aiSummary ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setShowInfo(v => !v)}
          >
            <Sparkles className="h-4 w-4" /> {showInfo ? "Hide" : "About"}
          </Button>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            disabled={explain.isPending}
            onClick={() => explain.mutate({ patientId, medicationId: med.id })}
          >
            {explain.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}{" "}
            Explain
          </Button>
        )}
        <div className="ml-auto flex items-center">
          {med.sourceScanId && (
            <Button
              size="icon"
              variant="ghost"
              asChild
              aria-label="Source scan"
            >
              <Link href={`/p/${patientId}/scans/${med.sourceScanId}`}>
                <FileImage className="h-4 w-4" />
              </Link>
            </Button>
          )}
          <Button
            size="icon"
            variant="ghost"
            aria-label={med.active ? "Pause" : "Resume"}
            onClick={() =>
              toggle.mutate({
                patientId,
                medicationId: med.id,
                data: { active: !med.active },
              })
            }
          >
            {med.active ? (
              <Pause className="h-4 w-4" />
            ) : (
              <Play className="h-4 w-4" />
            )}
          </Button>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Edit"
            onClick={onEdit}
          >
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            aria-label="Delete"
            onClick={onDelete}
            className="text-missed hover:text-missed"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </article>
  );
}

export default function Cabinet({ patientId }: { patientId: number }) {
  const utils = trpc.useUtils();
  const q = trpc.meds.list.useQuery({ patientId });
  const [editing, setEditing] = useState<Med | null>(null);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Med | null>(null);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("add")) setAdding(true);
  }, []);

  const refresh = () => {
    utils.meds.list.invalidate({ patientId });
    utils.patients.overview.invalidate({ patientId });
    utils.patients.list.invalidate();
    utils.alerts.list.invalidate();
    utils.safety.get.invalidate({ patientId });
    window.setTimeout(() => {
      utils.safety.get.invalidate({ patientId });
    }, 8000);
  };
  const create = trpc.meds.create.useMutation({
    onSuccess: m => {
      refresh();
      setAdding(false);
      toast.success(`${m.name} added to the cabinet`);
    },
    onError: e => toast.error(e.message),
  });
  const update = trpc.meds.update.useMutation({
    onSuccess: () => {
      refresh();
      setEditing(null);
      toast.success("Medicine updated");
    },
    onError: e => toast.error(e.message),
  });
  const del = trpc.meds.delete.useMutation({
    onSuccess: () => {
      refresh();
      setDeleting(null);
      toast.success("Medicine removed");
    },
    onError: e => toast.error(e.message),
  });
  const meds = q.data ?? [];
  const active = meds.filter(m => m.active);
  const paused = meds.filter(m => !m.active);

  return (
    <>
      <PageHeader
        eyebrow="Medicine cabinet"
        title="Every medicine, labelled"
        description="Edit schedules, record refills, or pause a medicine. Stock goes down automatically each time a dose is logged as taken."
      >
        <Button onClick={() => setAdding(true)}>
          <Plus className="h-4 w-4" /> Add medicine
        </Button>
      </PageHeader>
      <PageBody className="space-y-10">
        <SafetyPanel patientId={patientId} />
        {q.isLoading ? (
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
        ) : meds.length === 0 ? (
          <div className="mx-auto max-w-md py-10 text-center">
            <img
              src={EMPTY}
              alt=""
              className="mx-auto mb-5 h-36 w-36 rounded-full object-cover mix-blend-multiply"
            />
            <h2 className="text-2xl font-medium">The cabinet is empty</h2>
            <p className="mt-2 text-muted-foreground">
              Scan a prescription to fill it in seconds, or add a medicine by
              hand.
            </p>
            <div className="mt-5 flex justify-center gap-2">
              <Button asChild>
                <Link href={`/p/${patientId}/scan`}>Scan prescription</Link>
              </Button>
              <Button variant="outline" onClick={() => setAdding(true)}>
                Add manually
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="grid gap-5 md:grid-cols-2 2xl:grid-cols-3">
              {active.map(m => (
                <MedLabel
                  key={m.id}
                  med={m}
                  patientId={patientId}
                  onChanged={refresh}
                  onEdit={() => setEditing(m)}
                  onDelete={() => setDeleting(m)}
                />
              ))}
            </div>
            {paused.length > 0 && (
              <section>
                <h2 className="eyebrow mb-3">Paused</h2>
                <div className="grid gap-5 md:grid-cols-2 2xl:grid-cols-3">
                  {paused.map(m => (
                    <MedLabel
                      key={m.id}
                      med={m}
                      patientId={patientId}
                      onChanged={refresh}
                      onEdit={() => setEditing(m)}
                      onDelete={() => setDeleting(m)}
                    />
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </PageBody>
      <MedFormDialog
        open={adding}
        onOpenChange={setAdding}
        title="Add a medicine"
        busy={create.isPending}
        onSubmit={d => create.mutate({ patientId, data: draftToPayload(d) })}
      />
      <MedFormDialog
        open={!!editing}
        onOpenChange={o => !o && setEditing(null)}
        title={`Edit ${editing?.name ?? "medicine"}`}
        initial={editing ? medToDraft(editing) : undefined}
        busy={update.isPending}
        onSubmit={d =>
          editing &&
          update.mutate({
            patientId,
            medicationId: editing.id,
            data: draftToPayload(d),
          })
        }
      />
      <AlertDialog
        open={!!deleting}
        onOpenChange={o => !o && setDeleting(null)}
      >
        <AlertDialogContent className="bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This deletes the medicine and its dose history. To stop reminders
              but keep history, pause it instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-missed hover:bg-missed/90"
              onClick={() =>
                deleting && del.mutate({ patientId, medicationId: deleting.id })
              }
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
