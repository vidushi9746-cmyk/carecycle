import { AppShell, PageBody, PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { browserTimezone, timezoneList } from "@/lib/format";
import { trpc } from "@/lib/trpc";
import { Loader2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { LANGUAGES, type LanguageCode } from "@shared/languages";

export type PatientDraft = {
  name: string;
  age: string;
  conditions: string;
  allergies: string;
  notes: string;
  timezone: string;
  graceMinutes: number;
  language: LanguageCode;
};

export function toPatientPayload(d: PatientDraft) {
  return {
    name: d.name.trim(),
    age: d.age ? Number(d.age) : null,
    conditions: d.conditions.trim() || null,
    allergies: d.allergies.trim() || null,
    notes: d.notes.trim() || null,
    timezone: d.timezone,
    graceMinutes: d.graceMinutes,
    language: d.language || "en",
  };
}

export function PatientProfileForm({
  initial,
  submitLabel,
  busy,
  onSubmit,
}: {
  initial?: Partial<PatientDraft>;
  submitLabel: string;
  busy?: boolean;
  onSubmit: (d: PatientDraft) => void;
}) {
  const [d, setD] = useState<PatientDraft>({
    name: "",
    age: "",
    conditions: "",
    allergies: "",
    notes: "",
    timezone: browserTimezone(),
    graceMinutes: 60,
    language: "en",
    ...initial,
  });
  const zones = useMemo(timezoneList, []);
  const set = <K extends keyof PatientDraft>(k: K, v: PatientDraft[K]) => setD(p => ({ ...p, [k]: v }));

  return (
    <form
      className="rx-label max-w-2xl space-y-5 p-6 sm:p-8"
      onSubmit={e => {
        e.preventDefault();
        onSubmit(d);
      }}
    >
      <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
        <div className="space-y-1.5">
          <Label htmlFor="p-name">Name</Label>
          <Input id="p-name" required value={d.name} onChange={e => set("name", e.target.value)} placeholder="e.g. Asha Sharma" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="p-age">Age</Label>
          <Input id="p-age" type="number" min={0} max={130} value={d.age} onChange={e => set("age", e.target.value)} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="p-cond">Conditions</Label>
        <Textarea id="p-cond" rows={2} value={d.conditions} onChange={e => set("conditions", e.target.value)} placeholder="Type 2 diabetes, hypertension, hypothyroidism" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="p-all">Allergies</Label>
        <Textarea id="p-all" rows={2} value={d.allergies} onChange={e => set("allergies", e.target.value)} placeholder="Penicillin, sulfa drugs — or 'none known'" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="p-notes">Care notes</Label>
        <Textarea id="p-notes" rows={2} value={d.notes} onChange={e => set("notes", e.target.value)} placeholder="Has trouble swallowing large tablets; prefers mornings" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>Timezone</Label>
          <Select value={d.timezone} onValueChange={v => set("timezone", v)}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="max-h-72">
              {zones.map(z => (
                <SelectItem key={z} value={z}>
                  {z.replace(/_/g, " ")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>Mark missed after</Label>
          <Select value={String(d.graceMinutes)} onValueChange={v => set("graceMinutes", Number(v))}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[30, 60, 90, 120, 180, 240].map(m => (
                <SelectItem key={m} value={String(m)}>
                  {m < 60 ? `${m} minutes` : `${m / 60} hour${m === 60 ? "" : "s"}`} past due
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label>Language for explanations &amp; status link</Label>
        <Select value={d.language || "en"} onValueChange={v => set("language", v as LanguageCode)}>
          <SelectTrigger className="w-full sm:max-w-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LANGUAGES.map(language => (
              <SelectItem key={language.code} value={language.code}>
                {language.native} · {language.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex justify-end">
        <Button type="submit" disabled={busy || !d.name.trim()}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

export default function PatientFormPage() {
  const { isAuthenticated } = useAuth();
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const create = trpc.patients.create.useMutation({
    onSuccess: p => {
      utils.patients.list.invalidate();
      toast.success(`${p.name} added`);
      navigate(`/p/${p.id}/scan`);
    },
    onError: e => toast.error(e.message),
  });
  return (
    <AppShell>
      {isAuthenticated && (
        <>
          <PageHeader eyebrow="New profile" title="Add a person in your care" description="Next you'll scan their prescription or add medicines by hand." />
          <PageBody>
            <PatientProfileForm submitLabel="Create profile" busy={create.isPending} onSubmit={d => create.mutate(toPatientPayload(d))} />
          </PageBody>
        </>
      )}
    </AppShell>
  );
}
