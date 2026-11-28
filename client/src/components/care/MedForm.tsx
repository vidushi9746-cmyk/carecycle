import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { fmtTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Loader2, Plus, X } from "lucide-react";
import { useEffect, useState } from "react";

export type MedDraft = {
  name: string;
  strength: string;
  form: string;
  dosePerIntake: number;
  doseUnit: string;
  times: string[];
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

const INSTRUCTION_PICKS = ["After food", "Before food", "With food", "Empty stomach", "At bedtime", "With plenty of water"];

export function TimesEditor({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [custom, setCustom] = useState("12:00");
  const add = (t: string) => onChange(Array.from(new Set([...value, t])).sort());
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-2">
        {value.length === 0 && <span className="text-sm text-muted-foreground">No reminder times — add at least one.</span>}
        {value.map(t => (
          <span key={t} className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/8 py-1 pl-3 pr-1.5 font-mono text-sm text-primary">
            {fmtTime(t)}
            <button type="button" aria-label={`Remove ${t}`} onClick={() => onChange(value.filter(v => v !== t))} className="rounded-full p-0.5 hover:bg-primary/15">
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
              value.includes(t) ? "border-primary/50 text-primary" : "border-border text-muted-foreground"
            )}
          >
            {label} <span className="font-mono">{t}</span>
          </button>
        ))}
        <div className="ml-auto flex items-center gap-1">
          <Input type="time" value={custom} onChange={e => setCustom(e.target.value)} className="h-8 w-28" />
          <Button type="button" size="sm" variant="outline" onClick={() => custom && add(custom)}>
            <Plus className="h-3.5 w-3.5" /> Add
          </Button>
        </div>
      </div>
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

export function MedFormDialog({ open, onOpenChange, initial, title, submitLabel = "Save medicine", busy, onSubmit }: Props) {
  const [d, setD] = useState<MedDraft>({ ...emptyMed(), ...initial });
  useEffect(() => {
    if (open) setD({ ...emptyMed(), ...initial });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const set = <K extends keyof MedDraft>(k: K, v: MedDraft[K]) => setD(prev => ({ ...prev, [k]: v }));
  const daily = d.dosePerIntake * d.times.length;
  const days = daily > 0 ? Math.floor(d.stockQuantity / daily) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto bg-card sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">{title}</DialogTitle>
          <DialogDescription>Reminder times use the patient's local timezone.</DialogDescription>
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
              <Input id="m-name" required value={d.name} onChange={e => set("name", e.target.value)} placeholder="e.g. Metformin" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="m-strength">Strength</Label>
              <Input id="m-strength" value={d.strength} onChange={e => set("strength", e.target.value)} placeholder="500 mg" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="m-dose">Per dose</Label>
              <Input id="m-dose" type="number" min={0.25} step={0.25} value={d.dosePerIntake} onChange={e => set("dosePerIntake", Number(e.target.value))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="m-unit">Unit</Label>
              <Input id="m-unit" value={d.doseUnit} onChange={e => set("doseUnit", e.target.value)} placeholder="tablet" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="m-form">Form</Label>
              <Input id="m-form" value={d.form} onChange={e => set("form", e.target.value)} placeholder="tablet" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Reminder times</Label>
            <TimesEditor value={d.times} onChange={v => set("times", v)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="m-instr">Instructions</Label>
            <Input id="m-instr" value={d.instructions} onChange={e => set("instructions", e.target.value)} placeholder="After food" />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {INSTRUCTION_PICKS.map(p => (
                <button key={p} type="button" onClick={() => set("instructions", p)} className="rounded border border-border px-2 py-0.5 text-xs text-muted-foreground hover:border-primary hover:text-primary">
                  {p}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="m-purpose">What it's for</Label>
            <Input id="m-purpose" value={d.purpose} onChange={e => set("purpose", e.target.value)} placeholder="Blood sugar control" />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="m-start">Start date</Label>
              <Input id="m-start" type="date" value={d.startDate} onChange={e => set("startDate", e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="m-end">End date (optional)</Label>
              <Input id="m-end" type="date" value={d.endDate} onChange={e => set("endDate", e.target.value)} />
            </div>
          </div>
          <div className="perforation" />
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="m-stock">Stock on hand ({d.doseUnit || "units"})</Label>
              <Input id="m-stock" type="number" min={0} step={0.5} value={d.stockQuantity} onChange={e => set("stockQuantity", Number(e.target.value))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="m-thr">Refill nudge at (days left)</Label>
              <Input id="m-thr" type="number" min={0} max={180} value={d.refillThresholdDays} onChange={e => set("refillThresholdDays", Number(e.target.value))} />
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            {days === null ? "Add reminder times to estimate supply." : `That's about ${days} day${days === 1 ? "" : "s"} of supply at ${daily} ${d.doseUnit}/day.`}
          </p>
          <div className="flex items-center justify-between rounded-md border bg-muted/40 px-4 py-3">
            <div>
              <div className="text-sm font-medium">Active</div>
              <div className="text-xs text-muted-foreground">Paused medicines don't create reminders.</div>
            </div>
            <Switch checked={d.active} onCheckedChange={v => set("active", v)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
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

/** Convert a draft to the API payload. */
export function draftToPayload(d: MedDraft) {
  return {
    name: d.name.trim(),
    strength: d.strength.trim() || null,
    form: d.form.trim() || null,
    dosePerIntake: d.dosePerIntake > 0 ? d.dosePerIntake : 1,
    doseUnit: d.doseUnit.trim() || "tablet",
    times: d.times,
    instructions: d.instructions.trim() || null,
    purpose: d.purpose.trim() || null,
    startDate: d.startDate || null,
    endDate: d.endDate || null,
    stockQuantity: Math.max(0, d.stockQuantity || 0),
    refillThresholdDays: Math.max(0, Math.round(d.refillThresholdDays || 0)),
    active: d.active,
  };
}
