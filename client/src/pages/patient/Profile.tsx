import { PageBody, PageHeader } from "@/components/AppShell";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import Members from "@/components/care/Members";
import { trpc } from "@/lib/trpc";
import { PatientProfileForm, toPatientPayload } from "@/pages/PatientForm";
import type { LanguageCode } from "@shared/languages";
import { Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useLocation } from "wouter";

export default function Profile({ patientId }: { patientId: number }) {
  const utils = trpc.useUtils();
  const [, navigate] = useLocation();
  const q = trpc.patients.get.useQuery({ patientId });
  const update = trpc.patients.update.useMutation({
    onSuccess: () => {
      utils.patients.invalidate();
      toast.success("Profile saved");
    },
    onError: e => toast.error(e.message),
  });
  const del = trpc.patients.delete.useMutation({
    onSuccess: () => {
      utils.patients.list.invalidate();
      toast.success("Profile deleted");
      navigate("/app");
    },
    onError: e => toast.error(e.message),
  });
  if (q.isLoading || !q.data) return <PageBody><Loader2 className="h-5 w-5 animate-spin text-primary" /></PageBody>;
  const p = q.data;
  return (
    <>
      <PageHeader eyebrow="Profile" title={p.name} description="The assistant and scans use this information to flag allergy conflicts and explain medicines." />
      <PageBody className="space-y-10">
        <PatientProfileForm
          key={p.updatedAt.toString()}
          initial={{
            name: p.name,
            age: p.age?.toString() ?? "",
            conditions: p.conditions ?? "",
            allergies: p.allergies ?? "",
            notes: p.notes ?? "",
            timezone: p.timezone,
            graceMinutes: p.graceMinutes,
            language: (p.language as LanguageCode) ?? "en",
          }}
          submitLabel="Save profile"
          busy={update.isPending}
          onSubmit={d => update.mutate({ patientId, data: toPatientPayload(d) })}
        />
        <Members patientId={patientId} />
        {p.role === "owner" && <div className="max-w-2xl rounded-md border border-missed/30 p-5">
          <h2 className="text-lg font-medium">Delete this profile</h2>
          <p className="mt-1 text-sm text-muted-foreground">Removes all medicines, dose history, scans, chat, wellness history and the status link for {p.name}. This can't be undone.</p>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline" className="mt-3 border-missed/40 text-missed hover:text-missed">
                <Trash2 className="h-4 w-4" /> Delete profile
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent className="bg-card">
              <AlertDialogHeader>
                <AlertDialogTitle>Delete {p.name}'s profile?</AlertDialogTitle>
                <AlertDialogDescription>All medicines, history, scans, wellness records and the caregiver link will be permanently removed.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction className="bg-missed hover:bg-missed/90" onClick={() => del.mutate({ patientId })}>
                  Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>}
      </PageBody>
    </>
  );
}
