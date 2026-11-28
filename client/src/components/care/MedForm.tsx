import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { fmtTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Loader2, Plus, X } from "lucide-react";
import { useEffect, useState } from "react";

export type ScheduleType = "daily" | "interval" | "weekly" | "as_needed";
export type TaperStepDraft = { startDate: string; dosePerIntake: number };

export type MedDraft = {
  name: string;
  strength: string;
  form: string;
  dosePerIntake: number;
  doseUnit: string;
  times: string[];
  scheduleType: ScheduleType;
  intervalDays: number;
  weekdays: number[];
  taperSteps: TaperStepDraft[];
  maxPerDay: number | null;
  packSize: number | null;
  instructions: string;
  purpose: string;
  startDate: string;
  endDate: string;
  stockQuantity: number;
  refillThresholdDays: number;
  active: boolean;
};

export const emptyMed = (): MedDraft => ({
  name: "",
  strength: "",
  form: "tablet",
  dosePerIntake: 1,
  doseUnit: "tablet",
  times: ["09:00"],
  scheduleType: "daily",
  intervalDays: 2,
  weekdays: [],
  taperSteps: [],
  maxPerDay: null,
  packSize: null,
  instructions: "",
  purpose: "",
  startDate: "",
  endDate: "",
  stockQuantity: 0,
  refillThresholdDays: 5,
  active: true,
});

const PRESETS = [
  ["Morning", "08:00"],
  ["Breakfast", "09:00"],
  ["Lunch", "14:00"],
  ["Evening", "18:00"],
  ["Dinner", "21:00"],
  ["Bedtime", "22:00"],
] as const;

const INSTRUCTION_PICKS = [
  "After food",
  "Before food",
  "With food",
  "Empty stomach",
  "At bedtime",
  "With plenty of water",
];
const WEEKDAYS = [
  [1, "Mon"],
  [2, "Tue"],
  [3, "Wed"],
  [4, "Thu"],
  [5, "Fri"],
  [6, "Sat"],
  [7, "Sun"],
] as const;

export function TimesEditor({
  value,
  onChange,
}: {
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const [custom, setCustom] = useState("12:00");
  const add = (t: string) =>
    onChange(Array.from(new Set([...value, t])).sort());
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-2">
        {value.length === 0 && (
          <span className="text-sm text-muted-foreground">
            No reminder times — add at least one.
          </span>
        )}
        {value.map(t => (
          <span
            key={t}
            className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/8 py-1 pl-3 pr-1.5 font-mono text-sm text-primary"
          >
            {fmtTime(t)}
            <button
              type="button"
              aria-label={`Remove ${t}`}
              onClick={() => onChange(value.filter(v => v !== t))}
              className="rounded-full p-0.5 hover:bg-primary/15"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {PRESETS.map(([label, t]) => (
          <button
            key={t}
            type="button"
            onClick={() => add(t)}
            className={cn(
              "rounded border px-2 py-1 text-xs transition-colors hover:border-primary hover:text-primary",
              value.includes(t)
                ? "border-primary/50 text-primary"
                : "border-border text-muted-foreground"
            )}
          >
            {label} <span className="font-mono">{t}</span>
          </button>
        ))}
        <div className="ml-auto flex items-center gap-1">
          <Input
            type="time"
            value={custom}
            onChange={e => setCustom(e.target.value)}
            className="h-8 w-28"
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => custom && add(custom)}
          >
            <Plus className="h-3.5 w-3.5" /> Add
          </Button>
        </div>
      </div>
    </div>
  );
}

function ScheduleEditor({
  draft,
  set,
}: {
  draft: MedDraft;
  set: <K extends keyof MedDraft>(key: K, value: MedDraft[K]) => void;
}) {
  const toggleWeekday = (day: number) => {
    const weekdays = draft.weekdays.includes(day)
      ? draft.weekdays.filter(d => d !== day)
      : [...draft.weekdays, day].sort((a, b) => a - b);
    set("weekdays", weekdays);
  };
  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <Label htmlFor="m-schedule">Schedule</Label>
        <select
          id="m-schedule"
          value={draft.scheduleType}
          onChange={e => set("scheduleType", e.target.value as ScheduleType)}
          className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="daily">Daily</option>
          <option value="interval">Every N days</option>
          <option value="weekly">Specific weekdays</option>
          <option value="as_needed">As needed</option>
        </select>
      </div>
      {draft.scheduleType === "interval" && (
        <div className="space-y-1.5">
          <Label htmlFor="m-interval">Repeat every (days)</Label>
          <Input
            id="m-interval"
            type="number"
            min={1}
            max={90}
            value={draft.intervalDays}
            onChange={e =>
              set("intervalDays", Math.max(1, Number(e.target.value) || 1))
            }
          />
        </div>
      )}
      {draft.scheduleType === "weekly" && (
        <div className="space-y-1.5">
          <Label>Weekdays</Label>
          <div className="flex flex-wrap gap-1.5">
            {WEEKDAYS.map(([day, label]) => (
              <button
                key={day}
                type="button"
                onClick={() => toggleWeekday(day)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  draft.weekdays.includes(day)
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border text-muted-foreground hover:border-primary hover:text-primary"
                )}
                aria-pressed={draft.weekdays.includes(day)}
              >
                {label}
              </button>
            ))}
          </div>
          {!draft.weekdays.length && (
            <p className="text-xs text-due">Choose at least one weekday.</p>
          )}
        </div>
      )}
      {draft.scheduleType === "as_needed" && (
        <div className="space-y-1.5">
          <Label htmlFor="m-max">Daily limit (optional)</Label>
          <Input
            id="m-max"
            type="number"
            min={1}
            max={24}
            value={draft.maxPerDay ?? ""}
            onChange={e =>
              set(
                "maxPerDay",
                e.target.value ? Math.max(1, Number(e.target.value)) : null
              )
            }
            placeholder="No limit"
          />
          <p className="text-xs text-muted-foreground">
            As-needed medicines do not create reminder times.
          </p>
        </div>
      )}
      {draft.scheduleType !== "as_needed" && (
        <div className="space-y-1.5">
          <Label>Reminder times</Label>
          <TimesEditor value={draft.times} onChange={v => set("times", v)} />
        </div>
      )}
    </div>
  );
}

function TaperEditor({
  steps,
  onChange,
}: {
  steps: TaperStepDraft[];
  onChange: (steps: TaperStepDraft[]) => void;
}) {
  const add = () => onChange([...steps, { startDate: "", dosePerIntake: 1 }]);
  return (
    <div className="space-y-2.5">
      {steps.map((step, index) => (
        <div
          key={`${index}-${step.startDate}`}
          className="grid items-end gap-2 sm:grid-cols-[1fr_8rem_auto]"
        >
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Starts on</Label>
            <Input
              type="date"
              value={step.startDate}
              onChange={e =>
                onChange(
                  steps.map((s, i) =>
                    i === index ? { ...s, startDate: e.target.value } : s
                  )
                )
              }
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">
              Units per dose
            </Label>
            <Input
              type="number"
              min={0}
              step={0.25}
              value={step.dosePerIntake}
              onChange={e =>
                onChange(
                  steps.map((s, i) =>
                    i === index
                      ? {
                          ...s,
                          dosePerIntake: Math.max(0, Number(e.target.value)),
                        }
                      : s
                  )
                )
              }
            />
          </div>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Remove taper step"
            onClick={() => onChange(steps.filter((_, i) => i !== index))}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      ))}
      <Button type="button" size="sm" variant="outline" onClick={add}>
        <Plus className="h-3.5 w-3.5" /> Add taper step
      </Button>
      <p className="text-xs text-muted-foreground">
        From this date, take N units. Leave the list empty if the dose does not
        taper.
      </p>
    </div>
  );
}

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initial?: Partial<MedDraft>;
  title: string;
  submitLabel?: string;
  busy?: boolean;
  onSubmit: (draft: MedDraft) => void;
};

export function MedFormDialog({
  open,
  onOpenChange,
  initial,
  title,
  submitLabel = "Save medicine",
  busy,
  onSubmit,
}: Props) {
  const [d, setD] = useState<MedDraft>({ ...emptyMed(), ...initial });
  useEffect(() => {
    if (open) setD({ ...emptyMed(), ...initial });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = <K extends keyof MedDraft>(k: K, v: MedDraft[K]) =>
    setD(prev => ({ ...prev, [k]: v }));
  const daily =
    d.scheduleType === "as_needed"
      ? null
      : d.dosePerIntake *
        d.times.length *
        (d.scheduleType === "interval"
          ? 1 / Math.max(1, d.intervalDays)
          : d.scheduleType === "weekly"
            ? d.weekdays.length / 7
            : 1);
  const days = daily && daily > 0 ? Math.floor(d.stockQuantity / daily) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto bg-card sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">{title}</DialogTitle>
          <DialogDescription>
            Reminder times use the patient's local timezone.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-5"
          onSubmit={e => {
            e.preventDefault();
            onSubmit(d);
          }}
        >
          <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
            <div className="space-y-1.5">
              <Label htmlFor="m-name">Medicine name</Label>
              <Input
                id="m-name"
                required
                value={d.name}
                onChange={e => set("name", e.target.value)}
                placeholder="e.g. Metformin"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="m-strength">Strength</Label>
              <Input
                id="m-strength"
                value={d.strength}
                onChange={e => set("strength", e.target.value)}
                placeholder="500 mg"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="m-dose">Per dose</Label>
              <Input
                id="m-dose"
                type="number"
                min={0.25}
                step={0.25}
                value={d.dosePerIntake}
                onChange={e => set("dosePerIntake", Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="m-unit">Unit</Label>
              <Input
                id="m-unit"
                value={d.doseUnit}
                onChange={e => set("doseUnit", e.target.value)}
                placeholder="tablet"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="m-form">Form</Label>
              <Input
                id="m-form"
                value={d.form}
                onChange={e => set("form", e.target.value)}
                placeholder="tablet"
              />
            </div>
          </div>
          <ScheduleEditor draft={d} set={set} />
          <div className="space-y-1.5">
            <Label htmlFor="m-instr">Instructions</Label>
            <Input
              id="m-instr"
              value={d.instructions}
              onChange={e => set("instructions", e.target.value)}
              placeholder="After food"
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {INSTRUCTION_PICKS.map(p => (
                <button
                  key={p}
                  type="button"
                  onClick={() => set("instructions", p)}
                  className="rounded border border-border px-2 py-0.5 text-xs text-muted-foreground hover:border-primary hover:text-primary"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="m-purpose">What it's for</Label>
            <Input
              id="m-purpose"
              value={d.purpose}
              onChange={e => set("purpose", e.target.value)}
              placeholder="Blood sugar control"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="m-start">Start date</Label>
              <Input
                id="m-start"
                type="date"
                value={d.startDate}
                onChange={e => set("startDate", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="m-end">End date (optional)</Label>
              <Input
                id="m-end"
                type="date"
                value={d.endDate}
                onChange={e => set("endDate", e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-2 rounded-md border border-border/80 bg-muted/25 p-3">
            <div>
              <Label>Tapering dose (optional)</Label>
              <p className="text-xs text-muted-foreground">
                Add dates when the dose changes.
              </p>
            </div>
            <TaperEditor
              steps={d.taperSteps}
              onChange={v => set("taperSteps", v)}
            />
          </div>
          <div className="perforation" />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="m-stock">
                Stock on hand ({d.doseUnit || "units"})
              </Label>
              <Input
                id="m-stock"
                type="number"
                min={0}
                step={0.5}
                value={d.stockQuantity}
                onChange={e => set("stockQuantity", Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="m-pack">Pack size (optional)</Label>
              <Input
                id="m-pack"
                type="number"
                min={0.25}
                step={0.25}
                value={d.packSize ?? ""}
                onChange={e =>
                  set(
                    "packSize",
                    e.target.value ? Math.max(0, Number(e.target.value)) : null
                  )
                }
              />
              <p className="text-xs text-muted-foreground">
                Used by the one-tap Refilled button.
              </p>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="m-thr">
                Remind me to refill N days before running out
              </Label>
              <Input
                id="m-thr"
                type="number"
                min={0}
                max={180}
                value={d.refillThresholdDays}
                onChange={e =>
                  set("refillThresholdDays", Number(e.target.value))
                }
              />
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            {days === null
              ? d.scheduleType === "as_needed"
                ? "As-needed medicines show stock without estimating days of supply."
                : "Add reminder times to estimate supply."
              : `That's about ${days} day${days === 1 ? "" : "s"} of supply at ${Math.round((daily ?? 0) * 100) / 100} ${d.doseUnit}/day.`}
          </p>
          <div className="flex items-center justify-between rounded-md border bg-muted/40 px-4 py-3">
            <div>
              <div className="text-sm font-medium">Active</div>
              <div className="text-xs text-muted-foreground">
                Paused medicines don't create reminders.
              </div>
            </div>
            <Switch
              checked={d.active}
              onCheckedChange={v => set("active", v)}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !d.name.trim()}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Convert a draft to the API payload, preserving nulls for cleared optional fields. */
export function draftToPayload(d: MedDraft) {
  const taperSteps = d.taperSteps.filter(
    s => s.startDate && Number.isFinite(s.dosePerIntake)
  );
  return {
    name: d.name.trim(),
    strength: d.strength.trim() || null,
    form: d.form.trim() || null,
    dosePerIntake: d.dosePerIntake > 0 ? d.dosePerIntake : 1,
    doseUnit: d.doseUnit.trim() || "tablet",
    times: d.scheduleType === "as_needed" ? [] : d.times,
    instructions: d.instructions.trim() || null,
    purpose: d.purpose.trim() || null,
    startDate: d.startDate || null,
    endDate: d.endDate || null,
    stockQuantity: Math.max(0, d.stockQuantity || 0),
    refillThresholdDays: Math.max(0, Math.round(d.refillThresholdDays || 0)),
    active: d.active,
    scheduleType: d.scheduleType,
    intervalDays:
      d.scheduleType === "interval"
        ? Math.max(1, Math.round(d.intervalDays || 1))
        : 1,
    weekdays:
      d.scheduleType === "weekly" && d.weekdays.length ? d.weekdays : null,
    taperSteps: taperSteps.length ? taperSteps : null,
    maxPerDay:
      d.scheduleType === "as_needed" && d.maxPerDay
        ? Math.max(1, Math.round(d.maxPerDay))
        : null,
    packSize: d.packSize && d.packSize > 0 ? d.packSize : null,
  };
}
